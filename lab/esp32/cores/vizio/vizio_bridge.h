// Vizio Lab: the client of the board bridge, the Unix socket the Vizio Lab
// companion serves (VIZIO_BOARD_SOCK, default /run/vizio/board.sock).
//
// Wire format (lab/README.md): one JSON object per line. A request is
// {"id", "op", ...fields}; the reply is {"id", "ok": true, ...fields} or
// {"id", "ok": false, "error": {"type", "errno", "message"}}.
//
// Pins go out as ESP32 GPIO numbers with "numbering": "gpio". One connection
// is shared by every thread; a call holds a lock from send to reply. The
// connection opens on first use and reopens once when the companion drops it
// (a design update restarts the bridge, not the sketch). A small hand-written
// JSON encoder and decoder; no third-party library.
#pragma once

#include <stddef.h>
#include <stdint.h>
#include <string>
#include <utility>
#include <vector>

namespace vizio {

struct Json {
  enum Type { Null, Bool, Number, String, Array, Object };
  Type type = Null;
  bool b = false;
  double num = 0;
  std::string str;
  std::vector<Json> arr;
  std::vector<std::pair<std::string, Json>> obj;

  const Json *get(const char *key) const;  // nullptr when absent or not an object
  bool isNull() const { return type == Null; }
  long long asInt(long long fallback = 0) const;
  double asNum(double fallback = 0) const;
};

// Parses one JSON text; false when malformed.
bool parseJson(const std::string &text, Json &out);
// A JSON string literal for s (quotes included).
std::string jsonString(const std::string &s);

// A request under construction: Request("gpio.write").num("pin", 2)...
class Request {
 public:
  explicit Request(const char *op);
  Request &num(const char *key, double v);
  Request &integer(const char *key, long long v);
  Request &str(const char *key, const char *v);
  Request &boolean(const char *key, bool v);
  Request &null(const char *key);
  Request &bytes(const char *key, const uint8_t *data, size_t len);
  // A pin field pair: "pin": n, "numbering": "gpio".
  Request &pin(int gpio);
  std::string line(unsigned long id) const;
  const std::string &op() const { return op_; }

 private:
  std::string op_;
  std::string fields_;
};

struct Reply {
  bool ok = false;
  bool transport = false;  // the bridge couldn't be reached (no reply at all)
  Json body;               // the reply's fields (ok replies)
  std::string errType;     // "ValueError", "OSError", "FileNotFoundError", ...
  int errnum = 0;
  std::string message;
};

// Sends one request and waits for its reply. Thread-safe.
Reply call(const Request &req);

// The core's handling of a failed call: logs "E (ms) <tag>: <message>" and
// returns false; true when the reply is ok.
bool check(const Reply &r, const char *tag);

// Counts bridge calls and sleeps, so main() can tell an idle loop() from a
// busy one.
extern volatile unsigned long activity;

// Before exit: puts the pins this program drove back to inputs and stops its
// PWM, as a reset would (best effort, never blocks for long).
void releasePins();

}  // namespace vizio
