// Vizio Lab: the board bridge client (see vizio_bridge.h).
#include "vizio_bridge.h"

#include <errno.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>

#include "esp32-hal.h"
#include "pins_arduino.h"
#include "vizio_internal.h"

namespace vizio {

volatile unsigned long activity = 0;

// ---------------------------------------------------------------- JSON

const Json *Json::get(const char *key) const {
  if (type != Object) return nullptr;
  for (const auto &kv : obj)
    if (kv.first == key) return &kv.second;
  return nullptr;
}

long long Json::asInt(long long fallback) const {
  if (type == Number) return (long long)num;
  if (type == Bool) return b ? 1 : 0;
  return fallback;
}

double Json::asNum(double fallback) const {
  if (type == Number) return num;
  if (type == Bool) return b ? 1 : 0;
  return fallback;
}

namespace {

struct Parser {
  const std::string &s;
  size_t i = 0;
  explicit Parser(const std::string &text) : s(text) {}

  void ws() {
    while (i < s.size() && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r')) i++;
  }
  bool lit(const char *w) {
    size_t n = strlen(w);
    if (s.compare(i, n, w) != 0) return false;
    i += n;
    return true;
  }
  static void utf8(std::string &out, unsigned cp) {
    if (cp < 0x80) {
      out += (char)cp;
    } else if (cp < 0x800) {
      out += (char)(0xC0 | (cp >> 6));
      out += (char)(0x80 | (cp & 0x3F));
    } else if (cp < 0x10000) {
      out += (char)(0xE0 | (cp >> 12));
      out += (char)(0x80 | ((cp >> 6) & 0x3F));
      out += (char)(0x80 | (cp & 0x3F));
    } else {
      out += (char)(0xF0 | (cp >> 18));
      out += (char)(0x80 | ((cp >> 12) & 0x3F));
      out += (char)(0x80 | ((cp >> 6) & 0x3F));
      out += (char)(0x80 | (cp & 0x3F));
    }
  }
  bool hex4(unsigned &v) {
    if (i + 4 > s.size()) return false;
    v = 0;
    for (int k = 0; k < 4; k++) {
      char c = s[i++];
      v <<= 4;
      if (c >= '0' && c <= '9') v |= c - '0';
      else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10;
      else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10;
      else return false;
    }
    return true;
  }
  bool string(std::string &out) {
    if (i >= s.size() || s[i] != '"') return false;
    i++;
    while (i < s.size()) {
      char c = s[i++];
      if (c == '"') return true;
      if (c != '\\') {
        out += c;
        continue;
      }
      if (i >= s.size()) return false;
      char e = s[i++];
      switch (e) {
        case '"': out += '"'; break;
        case '\\': out += '\\'; break;
        case '/': out += '/'; break;
        case 'b': out += '\b'; break;
        case 'f': out += '\f'; break;
        case 'n': out += '\n'; break;
        case 'r': out += '\r'; break;
        case 't': out += '\t'; break;
        case 'u': {
          unsigned cp;
          if (!hex4(cp)) return false;
          if (cp >= 0xD800 && cp < 0xDC00 && i + 6 <= s.size() && s[i] == '\\' && s[i + 1] == 'u') {
            i += 2;
            unsigned lo;
            if (!hex4(lo)) return false;
            cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
          }
          utf8(out, cp);
          break;
        }
        default: return false;
      }
    }
    return false;
  }
  bool value(Json &v, int depth) {
    if (depth > 32) return false;
    ws();
    if (i >= s.size()) return false;
    char c = s[i];
    if (c == '{') {
      i++;
      v.type = Json::Object;
      ws();
      if (i < s.size() && s[i] == '}') { i++; return true; }
      for (;;) {
        ws();
        std::string key;
        if (!string(key)) return false;
        ws();
        if (i >= s.size() || s[i] != ':') return false;
        i++;
        Json item;
        if (!value(item, depth + 1)) return false;
        v.obj.emplace_back(std::move(key), std::move(item));
        ws();
        if (i < s.size() && s[i] == ',') { i++; continue; }
        if (i < s.size() && s[i] == '}') { i++; return true; }
        return false;
      }
    }
    if (c == '[') {
      i++;
      v.type = Json::Array;
      ws();
      if (i < s.size() && s[i] == ']') { i++; return true; }
      for (;;) {
        Json item;
        if (!value(item, depth + 1)) return false;
        v.arr.push_back(std::move(item));
        ws();
        if (i < s.size() && s[i] == ',') { i++; continue; }
        if (i < s.size() && s[i] == ']') { i++; return true; }
        return false;
      }
    }
    if (c == '"') {
      v.type = Json::String;
      return string(v.str);
    }
    if (lit("true")) { v.type = Json::Bool; v.b = true; return true; }
    if (lit("false")) { v.type = Json::Bool; v.b = false; return true; }
    if (lit("null")) { v.type = Json::Null; return true; }
    if (c == '-' || (c >= '0' && c <= '9')) {
      const char *start = s.c_str() + i;
      char *end = nullptr;
      double d = strtod(start, &end);
      if (end == start) return false;
      i += (size_t)(end - start);
      v.type = Json::Number;
      v.num = d;
      return true;
    }
    return false;
  }
};

}  // namespace

bool parseJson(const std::string &text, Json &out) {
  Parser p(text);
  out = Json();
  if (!p.value(out, 0)) return false;
  p.ws();
  return p.i == text.size();
}

std::string jsonString(const std::string &s) {
  std::string out = "\"";
  for (unsigned char c : s) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          snprintf(buf, sizeof buf, "\\u%04x", c);
          out += buf;
        } else {
          out += (char)c;
        }
    }
  }
  return out + "\"";
}

// ---------------------------------------------------------------- requests

Request::Request(const char *op) : op_(op) {}

static void appendKey(std::string &f, const char *key) {
  f += ',';
  f += jsonString(key);
  f += ':';
}

Request &Request::num(const char *key, double v) {
  appendKey(fields_, key);
  char buf[40];
  if (v == (double)(long long)v && v > -1e15 && v < 1e15) snprintf(buf, sizeof buf, "%lld", (long long)v);
  else snprintf(buf, sizeof buf, "%.17g", v);
  fields_ += buf;
  return *this;
}

Request &Request::integer(const char *key, long long v) {
  appendKey(fields_, key);
  fields_ += std::to_string(v);
  return *this;
}

Request &Request::str(const char *key, const char *v) {
  appendKey(fields_, key);
  fields_ += jsonString(v);
  return *this;
}

Request &Request::boolean(const char *key, bool v) {
  appendKey(fields_, key);
  fields_ += v ? "true" : "false";
  return *this;
}

Request &Request::null(const char *key) {
  appendKey(fields_, key);
  fields_ += "null";
  return *this;
}

Request &Request::bytes(const char *key, const uint8_t *data, size_t len) {
  appendKey(fields_, key);
  fields_ += '[';
  for (size_t k = 0; k < len; k++) {
    if (k) fields_ += ',';
    fields_ += std::to_string((unsigned)data[k]);
  }
  fields_ += ']';
  return *this;
}

Request &Request::pin(int gpio) {
  integer("pin", gpio);
  return str("numbering", "gpio");
}

std::string Request::line(unsigned long id) const {
  std::string out = "{\"id\":" + std::to_string(id) + ",\"op\":" + jsonString(op_) + fields_ + "}\n";
  return out;
}

// ---------------------------------------------------------------- the connection

namespace {

pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
int sock = -1;
std::string inbuf;
unsigned long nextId = 0;
bool helloDone = false;
bool downReported = false;
double lastFail = -1e9;

double nowSeconds() {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec + ts.tv_nsec / 1e9;
}

const char *sockPath() {
  const char *p = getenv("VIZIO_BOARD_SOCK");
  return (p && *p) ? p : "/run/vizio/board.sock";
}

void drop() {
  if (sock >= 0) close(sock);
  sock = -1;
  inbuf.clear();
}

bool connectNow() {
  const char *path = sockPath();
  struct sockaddr_un addr;
  memset(&addr, 0, sizeof addr);
  addr.sun_family = AF_UNIX;
  if (strlen(path) >= sizeof addr.sun_path) return false;
  strncpy(addr.sun_path, path, sizeof addr.sun_path - 1);
  int fd = socket(AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0) return false;
#ifdef SO_NOSIGPIPE
  int one = 1;
  setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
  // A reply that never comes must not hang the sketch forever.
  struct timeval tv = {10, 0};
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
  if (connect(fd, (struct sockaddr *)&addr, sizeof addr) != 0) {
    close(fd);
    return false;
  }
  sock = fd;
  inbuf.clear();
  return true;
}

// Sends one line, reads one reply line. False on any transport failure.
bool roundTrip(const std::string &line, std::string &reply) {
  if (sock < 0 && !connectNow()) return false;
  const char *p = line.data();
  size_t left = line.size();
  while (left) {
#ifdef MSG_NOSIGNAL
    ssize_t n = send(sock, p, left, MSG_NOSIGNAL);
#else
    ssize_t n = send(sock, p, left, 0);
#endif
    if (n < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    p += n;
    left -= (size_t)n;
  }
  for (;;) {
    size_t nl = inbuf.find('\n');
    if (nl != std::string::npos) {
      // Calls are one at a time on this connection, and a call that fails
      // drops the connection, so this line is the reply to this request. Its
      // "id" needn't be checked.
      reply = inbuf.substr(0, nl);
      inbuf.erase(0, nl + 1);
      return true;
    }
    char buf[4096];
    ssize_t n = recv(sock, buf, sizeof buf, 0);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) return false;
    inbuf.append(buf, (size_t)n);
  }
}

Reply parseReply(const std::string &raw) {
  Reply r;
  Json j;
  if (!parseJson(raw, j) || j.type != Json::Object) {
    r.errType = "RuntimeError";
    r.message = "the bridge sent a reply that isn't JSON";
    return r;
  }
  const Json *ok = j.get("ok");
  r.ok = ok && ok->type == Json::Bool && ok->b;
  if (r.ok) {
    r.body = std::move(j);
    return r;
  }
  const Json *err = j.get("error");
  if (err && err->type == Json::Object) {
    const Json *t = err->get("type");
    const Json *m = err->get("message");
    const Json *e = err->get("errno");
    if (t && t->type == Json::String) r.errType = t->str;
    if (m && m->type == Json::String) r.message = m->str;
    if (e && e->type == Json::Number) r.errnum = (int)e->num;
  }
  if (r.errType.empty()) r.errType = "RuntimeError";
  return r;
}

// Ops that only read: safe to send again after a dropped connection. Anything
// else may already have been delivered, so it fails rather than repeat.
bool isReadOp(const std::string &op) {
  static const char *const reads[] = {"hello", "gpio.read", "adc.read", "i2c.scan", "power.list", "avr.status"};
  for (const char *r : reads)
    if (op == r) return true;
  return op.compare(0, 7, "camera.") == 0;
}

Reply sendLocked(const Request &req) {
  Reply r;
  unsigned long id = ++nextId;
  std::string line = req.line(id), raw;
  bool sent = roundTrip(line, raw);
  if (!sent && sock >= 0 && isReadOp(req.op())) {
    // The companion restarted its socket: reconnect once (reads only).
    drop();
    id = ++nextId;
    line = req.line(id);
    sent = roundTrip(line, raw);
  }
  if (!sent) {
    drop();
    r.transport = true;
    r.errType = "RuntimeError";
    r.message = std::string("Vizio Lab's board is not running (no ") + sockPath() + ")";
    return r;
  }
  return parseReply(raw);
}

// The first call on a connection says hello, and warns when the lab serves
// another board than the one the sketch was built for.
void helloLocked() {
  helloDone = true;
  Reply r = sendLocked(Request("hello"));
  if (!r.ok) return;
  const Json *board = r.body.get("board");
  if (board && board->type == Json::String && board->str != VIZIO_BOARD_ID) {
    vizio_log('W', "vizio", "this sketch was built for the %s, but the lab's board is %s: pins may not match",
              VIZIO_BOARD_NAME, board->str.c_str());
  }
}

}  // namespace

void (*spiFlushHook)() = nullptr;
void (*spiForgetHook)() = nullptr;

Reply call(const Request &req) {
  activity = activity + 1;
  if (req.op() != "spi.transfer") {
    spiForget();
    spiFlush();
  }
  if (stopping && !shutdownThread) {
    // Shutting down: only the shutdown's own calls (releasing pins) go out.
    Reply r;
    r.transport = true;
    r.message = "stopping";
    return r;
  }
  pthread_mutex_lock(&lock);
  Reply r;
  if (sock < 0 && nowSeconds() - lastFail < 1.0) {
    // Down a moment ago: fail fast rather than retry on every call.
    r.transport = true;
    r.errType = "RuntimeError";
    r.message = std::string("Vizio Lab's board is not running (no ") + sockPath() + ")";
  } else {
    bool fresh = sock < 0;
    if (fresh && connectNow()) helloDone = false;
    if (sock >= 0 && !helloDone) helloLocked();
    r = sendLocked(req);
    if (r.transport) lastFail = nowSeconds();
  }
  bool report = false;
  if (r.transport) {
    report = !downReported;
    downReported = true;
  } else {
    downReported = false;
  }
  pthread_mutex_unlock(&lock);
  if (report) vizio_log('E', "vizio", "%s", r.message.c_str());
  return r;
}

bool check(const Reply &r, const char *tag) {
  if (r.ok) return true;
  if (r.transport) return false;  // reported once by call()
  vizio_log('E', tag, "%s", r.message.c_str());
  return false;
}

}  // namespace vizio
