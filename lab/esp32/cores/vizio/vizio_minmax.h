// Vizio Lab: min()/max() for C++, taking two values of different types
// (min(x, 10) with x a uint8_t), and std::abs and friends.
#pragma once

#ifdef __cplusplus
#include <algorithm>
#include <cmath>

using std::abs;
using std::isinf;
using std::isnan;
using ::round;

template <class T, class L>
auto min(const T &a, const L &b) -> decltype((b < a) ? b : a) {
  return (b < a) ? b : a;
}

template <class T, class L>
auto max(const T &a, const L &b) -> decltype((b < a) ? b : a) {
  return (a < b) ? b : a;
}
#endif
