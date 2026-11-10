// Vizio Lab: Preferences on a file per namespace (see Preferences.h).
//
// File format: one entry per line, "<key>\t<type number>\t<hex bytes>".
#include "Preferences.h"

#include <errno.h>
#include <stdio.h>
#include <sys/stat.h>
#include <unistd.h>

namespace {

const size_t NVS_KEY_MAX = 15;

std::string storeDir() {
  const char *dir = getenv("VIZIO_NVS_DIR");
  if (dir && *dir) return dir;
  const char *home = getenv("HOME");
  return std::string(home && *home ? home : ".") + "/.vizio-nvs";
}

bool validName(const char *s) { return s && *s && strlen(s) <= NVS_KEY_MAX && !strchr(s, '/') && !strchr(s, '\t') && !strchr(s, '\n'); }

}  // namespace

Preferences::Preferences() {}
Preferences::~Preferences() { end(); }

bool Preferences::begin(const char *name, bool readOnly, const char *partition_label) {
  (void)partition_label;
  if (_started) return false;
  if (!validName(name)) {
    vizio_log('E', "Preferences", "nvs_open failed: the namespace name must be 1-15 characters (got \"%s\")",
              name ? name : "");
    return false;
  }
  _name = name;
  std::string dir = storeDir();
  mkdir(dir.c_str(), 0700);
  _path = dir + "/" + _name;
  _values.clear();
  FILE *f = fopen(_path.c_str(), "r");
  if (!f && readOnly) {
    // As in NVS: a namespace that was never written can't be opened read-only.
    return false;
  }
  if (f) {
    char line[8192];
    while (fgets(line, sizeof line, f)) {
      char *tab1 = strchr(line, '\t');
      if (!tab1) continue;
      *tab1 = 0;
      char *tab2 = strchr(tab1 + 1, '\t');
      if (!tab2) continue;
      *tab2 = 0;
      int type = atoi(tab1 + 1);
      if (type < PT_I8 || type >= PT_INVALID) continue;
      Entry e;
      e.type = (PreferenceType)type;
      for (char *p = tab2 + 1; p[0] && p[1] && p[0] != '\n'; p += 2) {
        unsigned v;
        if (sscanf(p, "%2x", &v) != 1) break;
        e.bytes.push_back((uint8_t)v);
      }
      _values[line] = e;
    }
    fclose(f);
  }
  _readOnly = readOnly;
  _started = true;
  return true;
}

void Preferences::end() {
  if (!_started) return;
  _started = false;
  _values.clear();
}

bool Preferences::save() {
  std::string tmp = _path + ".tmp";
  FILE *f = fopen(tmp.c_str(), "w");
  if (!f) {
    vizio_log('E', "Preferences", "can't write %s: %s", tmp.c_str(), strerror(errno));
    return false;
  }
  for (const auto &kv : _values) {
    fprintf(f, "%s\t%d\t", kv.first.c_str(), (int)kv.second.type);
    for (uint8_t b : kv.second.bytes) fprintf(f, "%02x", b);
    fputc('\n', f);
  }
  bool ok = fclose(f) == 0;
  return ok && rename(tmp.c_str(), _path.c_str()) == 0;
}

bool Preferences::clear() {
  if (!_started || _readOnly) return false;
  _values.clear();
  return save();
}

bool Preferences::remove(const char *key) {
  if (!_started || _readOnly || !key) return false;
  if (!_values.erase(key)) return false;
  return save();
}

size_t Preferences::put(const char *key, PreferenceType type, const void *data, size_t len) {
  if (!_started || _readOnly) return 0;
  if (!validName(key)) {
    vizio_log('E', "Preferences", "the key must be 1-15 characters (got \"%s\")", key ? key : "");
    return 0;
  }
  Entry e;
  e.type = type;
  e.bytes.assign((const uint8_t *)data, (const uint8_t *)data + len);
  _values[key] = e;
  if (!save()) return 0;
  return len;
}

const Preferences::Entry *Preferences::find(const char *key, PreferenceType type) {
  if (!_started || !key) return nullptr;
  auto it = _values.find(key);
  if (it == _values.end() || it->second.type != type) return nullptr;
  return &it->second;
}

#define VIZIO_PUT(fn, T, PT) \
  size_t Preferences::fn(const char *key, T value) { return put(key, PT, &value, sizeof value); }
#define VIZIO_GET(fn, T, PT)                                             \
  T Preferences::fn(const char *key, T defaultValue) {                   \
    const Entry *e = find(key, PT);                                      \
    if (!e || e->bytes.size() != sizeof(T)) return defaultValue;         \
    T v;                                                                 \
    memcpy(&v, e->bytes.data(), sizeof v);                               \
    return v;                                                            \
  }

VIZIO_PUT(putChar, int8_t, PT_I8)
VIZIO_PUT(putUChar, uint8_t, PT_U8)
VIZIO_PUT(putShort, int16_t, PT_I16)
VIZIO_PUT(putUShort, uint16_t, PT_U16)
VIZIO_PUT(putInt, int32_t, PT_I32)
VIZIO_PUT(putUInt, uint32_t, PT_U32)
VIZIO_PUT(putLong, int32_t, PT_I32)
VIZIO_PUT(putULong, uint32_t, PT_U32)
VIZIO_PUT(putLong64, int64_t, PT_I64)
VIZIO_PUT(putULong64, uint64_t, PT_U64)
VIZIO_PUT(putFloat, float, PT_BLOB)
VIZIO_PUT(putDouble, double, PT_BLOB)

VIZIO_GET(getChar, int8_t, PT_I8)
VIZIO_GET(getUChar, uint8_t, PT_U8)
VIZIO_GET(getShort, int16_t, PT_I16)
VIZIO_GET(getUShort, uint16_t, PT_U16)
VIZIO_GET(getInt, int32_t, PT_I32)
VIZIO_GET(getUInt, uint32_t, PT_U32)
VIZIO_GET(getLong, int32_t, PT_I32)
VIZIO_GET(getULong, uint32_t, PT_U32)
VIZIO_GET(getLong64, int64_t, PT_I64)
VIZIO_GET(getULong64, uint64_t, PT_U64)
VIZIO_GET(getFloat, float, PT_BLOB)
VIZIO_GET(getDouble, double, PT_BLOB)

size_t Preferences::putBool(const char *key, bool value) { return putUChar(key, value ? 1 : 0); }
bool Preferences::getBool(const char *key, bool defaultValue) { return getUChar(key, defaultValue ? 1 : 0) == 1; }

size_t Preferences::putString(const char *key, const char *value) {
  if (!value) return 0;
  size_t n = strlen(value);
  return put(key, PT_STR, value, n) == n ? n : 0;
}

size_t Preferences::putString(const char *key, String value) { return putString(key, value.c_str()); }

size_t Preferences::putBytes(const char *key, const void *value, size_t len) {
  if (!value || !len) return 0;
  return put(key, PT_BLOB, value, len);
}

bool Preferences::isKey(const char *key) { return _started && key && _values.count(key); }

PreferenceType Preferences::getType(const char *key) {
  if (!_started || !key) return PT_INVALID;
  auto it = _values.find(key);
  return it == _values.end() ? PT_INVALID : it->second.type;
}

size_t Preferences::getString(const char *key, char *value, size_t maxLen) {
  const Entry *e = find(key, PT_STR);
  if (!e) return 0;
  size_t len = e->bytes.size() + 1;  // with its terminating NUL, as NVS counts it
  if (!value || !maxLen) return len;
  if (len > maxLen) return 0;
  memcpy(value, e->bytes.data(), e->bytes.size());
  value[e->bytes.size()] = 0;
  return len;
}

String Preferences::getString(const char *key, String defaultValue) {
  const Entry *e = find(key, PT_STR);
  if (!e) return defaultValue;
  std::string s(e->bytes.begin(), e->bytes.end());
  return String(s.c_str());
}

size_t Preferences::getBytesLength(const char *key) {
  const Entry *e = find(key, PT_BLOB);
  return e ? e->bytes.size() : 0;
}

size_t Preferences::getBytes(const char *key, void *buf, size_t maxLen) {
  const Entry *e = find(key, PT_BLOB);
  if (!e) return 0;
  if (!buf || !maxLen) return e->bytes.size();
  if (e->bytes.size() > maxLen) return 0;
  memcpy(buf, e->bytes.data(), e->bytes.size());
  return e->bytes.size();
}

size_t Preferences::freeEntries() {
  // An NVS partition of 0x5000 bytes holds about 630 entries of 32 bytes.
  size_t used = _values.size();
  return used >= 630 ? 0 : 630 - used;
}
