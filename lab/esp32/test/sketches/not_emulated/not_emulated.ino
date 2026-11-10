// Vizio Lab test: a header the lab doesn't emulate stops the build with a
// reason ("not emulated by Vizio Lab: ..."). run.sh expects this to fail.
#include <driver/rmt.h>

void setup() {}
void loop() {}
