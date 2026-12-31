package app.cash.quickjs;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import static com.google.common.truth.Truth.assertThat;
import static org.junit.Assert.fail;

/** A site's script must not hold a thread, use up the memory or crash the app. */
public final class QuickJsLimitsTest {
  private static final long TIME_LIMIT_MILLIS = 300;
  private static final long MEMORY_LIMIT_BYTES = 32 * 1024 * 1024;

  /** Generous, so a busy computer does not fail the tests. */
  private static final long STOPPED_WITHIN_MILLIS = 5_000;

  private QuickJs quickjs;

  @Before public void setUp() {
    quickjs = QuickJs.create(TIME_LIMIT_MILLIS, MEMORY_LIMIT_BYTES);
  }

  @After public void tearDown() {
    quickjs.close();
  }

  interface Callback {
    String call(String argument);
  }

  interface Script {
    String run();
  }

  private void assertStopped(String script) {
    long start = System.nanoTime();
    try {
      quickjs.evaluate(script);
      fail("Not stopped: " + script);
    } catch (QuickJsException e) {
      assertThat(e).hasMessageThat().contains("ran for more than 300 ms");
    }
    assertThat((System.nanoTime() - start) / 1_000_000).isLessThan(STOPPED_WITHIN_MILLIS);
    assertThat(quickjs.evaluate("1 + 1")).isEqualTo(2);
  }

  private void assertFails(String script, String message) {
    try {
      quickjs.evaluate(script);
      fail("Did not fail: " + script);
    } catch (QuickJsException e) {
      assertThat(e).hasMessageThat().contains(message);
    }
    assertThat(quickjs.evaluate("1 + 1")).isEqualTo(2);
  }

  @Test public void endlessLoop() {
    assertStopped("while (true) {}");
  }

  @Test public void endlessLoopCannotCatchTheStop() {
    assertStopped("while (true) { try { while (true) {} } catch (e) {} finally { while (true) {} } }");
  }

  @Test public void endlessRegex() {
    assertStopped("/^(a+)+$/.test('a'.repeat(64) + 'b')");
  }

  @Test public void endlessSort() {
    assertStopped("var a = []; for (var i = 0; i < 1e5; i++) a.push(i);"
        + "while (true) a.sort(function(x, y) { return y - x; })");
  }

  /** The engine checks the time after a number of steps, and one of these steps is slow. */
  @Test public void slowBuiltIns() {
    assertStopped("var a = new Array(1e6).fill(1); while (true) a.indexOf(2)");
    assertStopped("var a = []; a.length = 4294967295; a.join('')");
    assertStopped("var a = []; a.length = 4294967295; a.sort()");
    assertStopped("var n = 3n; while (true) n ** 200000n");
    assertStopped("var s = '1;'.repeat(1e5); while (true) eval(s)");
  }

  @Test public void endlessGetterInTheResult() {
    assertStopped("var a = [1]; Object.defineProperty(a, 0, { get: function() { while (true) {} } }); a");
  }

  @Test public void endlessGetterInTheError() {
    assertStopped("throw { get message() { while (true) {} } }");
  }

  @Test public void endlessLoopInACallFromJava() {
    quickjs.evaluate("var script = { run: function() { while (true) {} } }");
    Script script = quickjs.get("script", Script.class);
    try {
      script.run();
      fail();
    } catch (QuickJsException e) {
      assertThat(e).hasMessageThat().contains("ran for more than 300 ms");
    }
  }

  @Test public void endlessLoopInAScriptThatACallbackRuns() {
    quickjs.set("callback", Callback.class, argument -> {
      try {
        return (String) quickjs.evaluate("while (true) {}");
      } catch (QuickJsException e) {
        return "carry on";
      }
    });
    assertStopped("callback.call(''); while (true) {}");
  }

  @Test public void timeInJavaDoesNotCount() {
    quickjs.set("callback", Callback.class, argument -> {
      long start = System.nanoTime();
      while (System.nanoTime() - start < 2 * TIME_LIMIT_MILLIS * 1_000_000) {} // Busy, not asleep.
      return argument;
    });
    assertThat(quickjs.evaluate("var n = 0; for (var i = 0; i < 1e5; i++) n++; callback.call('ok')"))
        .isEqualTo("ok");
  }

  @Test public void everyCallHasItsOwnTime() {
    for (int i = 0; i < 5; i++) {
      quickjs.evaluate("var end = Date.now() + 100; while (Date.now() < end) {}");
    }
  }

  @Test public void tooMuchMemory() {
    assertFails("var a = []; while (true) a.push('x'.repeat(100000) + a.length)", "out of memory");
  }

  @Test public void tooMuchMemoryCannotBeCaught() {
    assertFails("var a = []; while (true) { try { a.push(new Array(1000).fill(a.length)); } catch (e) {} }",
        "out of memory");
  }

  /**
   * The engine needs memory for the error that stops a script. How much is left when the memory
   * runs out depends on the script and the limit, so this tries many of both.
   */
  @Test(timeout = 60_000) public void fullMemoryDoesNotKeepAScriptAlive() {
    String[] scripts = {
        "var a = []; while (true) { try { a.push(new Array(1000).fill(a.length)); } catch (e) {} }",
        "var a = []; while (true) { try { a.push('x'.repeat(1000) + a.length); } catch (e) {} }",
        "var a = []; while (true) { try { a.push({}); } catch (e) {} }",
        "var a = []; while (true) { try { a.push([a.length]); } catch (e) { try { a.push({}); } catch (f) {} } }",
        "var a = []; function f() { while (true) { try { a.push({}); } catch (e) {} finally { continue; } } } f()",
        "var s = 'x'; while (true) { try { s += s; } catch (e) {} }",
    };
    for (String script : scripts) {
      for (int limit = 2_000_000; limit < 6_000_000; limit += 333_333) {
        try (QuickJs engine = QuickJs.create(50, limit)) {
          engine.evaluate(script);
          fail("Not stopped: " + script);
        } catch (QuickJsException e) {
          assertThat(e.getMessage()).containsMatch("out of memory|too long|ran for more than 50 ms");
        }
      }
    }
  }

  @Test public void endlessRecursion() {
    assertFails("function f() { return f() + 1; } f()", "stack");
  }

  @Test public void endlessRecursionOnASmallThread() throws Exception {
    for (long stack : new long[] { 300 * 1024, 512 * 1024, 1024 * 1024, 8 * 1024 * 1024 }) {
      Throwable[] error = new Throwable[1];
      Thread thread = new Thread(null, () -> {
        try {
          quickjs.evaluate("function f() { return [1].map(f); } f()");
        } catch (Throwable e) {
          error[0] = e;
        }
      }, "small", stack);
      thread.start();
      thread.join();
      assertThat(error[0]).isInstanceOf(QuickJsException.class);
    }
  }

  @Test public void arrayThatContainsItself() {
    assertFails("var a = []; a[0] = a; a", "nested too deeply");
    assertFails("var b = []; for (var i = 0; i < 50; i++) b.push(b); b", "nested too deeply");
  }

  @Test public void hugeResults() {
    assertFails("new Array(4294967295)", "too large");
    assertFails("var s = 'x'.repeat(1e6); new Array(1000).fill(s)", "too large");
    assertFails("var a = new Array(1000).fill(1); var b = new Array(1000).fill(a); new Array(1000).fill(b)",
        "too large");
  }

  /** The size limit is for each call to Java, not for all of them together. */
  @Test public void manyLargeArguments() {
    quickjs.close();
    quickjs = QuickJs.create(30_000, MEMORY_LIMIT_BYTES);
    quickjs.set("callback", Callback.class, argument -> argument);
    assertThat(quickjs.evaluate("var n = 0; for (var i = 0; i < 100; i++) n += callback.call('x'.repeat(1e6)).length; n"))
        .isEqualTo(100_000_000);
  }

  @Test public void strangeErrors() {
    assertFails("throw { get message() { throw 1; } }", "");
    assertFails("throw { message: Symbol('a') }", "");
    assertFails("throw { toString: function() { throw 1; } }", "");
    assertFails("throw null", "");
    assertFails("throw { message: 'odd', stack: '    at f (a.js:99999999999999:1)' }", "odd");
    assertFails("throw { message: 'odd', stack: ('at x (' + '('.repeat(1000) + '\\n').repeat(100) }", "odd");
  }

  @Test public void caughtJavaErrorIsNotBlamedLater() {
    quickjs.set("callback", Callback.class, argument -> {
      throw new IllegalStateException("from Java");
    });
    assertThat(quickjs.evaluate("var n = 0; for (var i = 0; i < 3; i++) try { callback.call(''); } catch (e) { n++ } n"))
        .isEqualTo(3);
    assertFails("throw new Error('from the script')", "from the script");
    assertStopped("try { callback.call(''); } catch (e) {} while (true) {}");
  }

  @Test public void scriptCanCatchAJavaError() {
    quickjs.set("callback", Callback.class, argument -> {
      throw new IllegalStateException("from Java");
    });
    assertThat(quickjs.evaluate("try { callback.call(''); } catch (e) { 'caught' }")).isEqualTo("caught");
  }

  @Test public void cannotCloseWhileRunning() {
    quickjs.set("callback", Callback.class, argument -> {
      quickjs.close();
      return "closed";
    });
    try {
      quickjs.evaluate("callback.call('')");
      fail();
    } catch (IllegalStateException e) {
      assertThat(e).hasMessageThat().contains("closed by its own script");
    }
  }

  @Test public void buildsStringsPieceByPiece() {
    assertThat(quickjs.evaluate("var s = ''; for (var i = 0; i < 5000; i++) s = s + 'ab'; s").toString())
        .hasLength(10_000);
  }

  @Test public void keepsZeroCharacters() {
    quickjs.set("callback", Callback.class, argument -> argument);
    assertThat(quickjs.evaluate("callback.call('a\\u0000b')")).isEqualTo("a\u0000b");
  }
}
