#ifndef ATAHON_QUICKJS_RUNCLOCK_H
#define ATAHON_QUICKJS_RUNCLOCK_H

#include <cstdint>
#include <ctime>

/**
 * Measures how long a script has run, and says when it has run too long.
 *
 * It counts the processor time of the thread, so a phone that is busy or asleep does not use up a
 * script's time. Time spent in Java methods that the script calls does not count either.
 */
class RunClock {
public:
  explicit RunClock(int64_t limitNanos) : limit(limitNanos) {}

  /** Around every call from Java that can run a script. Calls can be nested through a callback. */
  class Run {
  public:
    explicit Run(RunClock& clock) : clock(clock) {
      if (clock.depth++ == 0) {
        clock.spent = 0;
        clock.expired = false;
      }
      clock.since = now();
    }

    ~Run() {
      clock.spent += now() - clock.since;
      clock.depth--;
    }

    Run(const Run&) = delete;
    Run& operator=(const Run&) = delete;

  private:
    RunClock& clock;
  };

  /** Around every Java method that a script calls. */
  class Pause {
  public:
    explicit Pause(RunClock& clock) : clock(clock) {
      clock.spent += now() - clock.since;
    }

    ~Pause() {
      clock.since = now();
    }

    Pause(const Pause&) = delete;
    Pause& operator=(const Pause&) = delete;

  private:
    RunClock& clock;
  };

  /** Stays true until the outermost call ends, so a script cannot carry on after it was stopped. */
  bool hasExpired() {
    if (!expired && depth > 0 && spent + (now() - since) > limit) {
      expired = true;
    }
    return expired;
  }

  bool wasStopped() const { return expired; }
  bool isRunning() const { return depth > 0; }
  int64_t limitMillis() const { return limit / 1000000; }

private:
  static int64_t now() {
    timespec time;
    clock_gettime(CLOCK_THREAD_CPUTIME_ID, &time);
    return static_cast<int64_t>(time.tv_sec) * 1000000000 + time.tv_nsec;
  }

  const int64_t limit;
  int64_t spent = 0;
  int64_t since = 0;
  int depth = 0;
  bool expired = false;
};

#endif //ATAHON_QUICKJS_RUNCLOCK_H
