import threading
import time
import unittest
from pentad_calendar.range_queue import RangeQueue


class RangeQueueTests(unittest.TestCase):
    def test_cancelled_navigation_drops_backlog_and_active_reply(self):
        started = threading.Event()
        release = threading.Event()
        delivered = threading.Event()
        calls, replies = [], []

        def deliver(token, result):
            replies.append((token, result))
            delivered.set()

        queue = RangeQueue(deliver, 16)

        def slow():
            calls.append("active")
            started.set()
            if not release.wait(5):
                raise RuntimeError("test gate")
            return {"ok": True}

        try:
            self.assertTrue(queue.submit("active", slow))
            self.assertTrue(started.wait(5))
            queue.cancel("active")
            for i in range(500):
                token = str(i)
                self.assertTrue(queue.submit(token, lambda: calls.append("stale")))
                queue.cancel(token)
            self.assertTrue(queue.submit("current", lambda: calls.append("current") or {"ok": True}))
            release.set()
            self.assertTrue(delivered.wait(5))
            self.assertEqual(calls, ["active", "current"])
            self.assertEqual(replies, [("current", {"ok": True})])
        finally:
            release.set()
            queue.shutdown()

    def test_limit_exception_and_shutdown(self):
        started = threading.Event()
        release = threading.Event()
        done = threading.Event()
        replies = []

        def deliver(token, result):
            replies.append((token, result))
            if token == "good":
                done.set()

        def slow():
            started.set()
            release.wait(5)
            return {"ok": True}

        def broken():
            raise ValueError("synthetic malformed file")

        queue = RangeQueue(deliver, 2)
        try:
            self.assertTrue(queue.submit("a", slow))
            self.assertTrue(started.wait(5))
            self.assertTrue(queue.submit("b", broken))
            self.assertTrue(queue.submit("good", lambda: {"ok": True}))
            self.assertFalse(queue.submit("full", lambda: self.fail("over limit")))
            release.set()
            self.assertTrue(done.wait(5))
            self.assertEqual(replies, [("a", {"ok": True}), ("b", {"ok": False}), ("good", {"ok": True})])
        finally:
            release.set()
            queue.shutdown()
        self.assertFalse(queue.submit("closed", lambda: None))

    def test_shutdown_discards_queued_reads_and_late_active_reply(self):
        started = threading.Event()
        release = threading.Event()
        closed = threading.Event()
        replies, calls = [], []
        queue = RangeQueue(lambda token, result: replies.append(token), 16)

        def slow():
            calls.append("active")
            started.set()
            release.wait(5)
            return {"ok": True}

        def close():
            queue.shutdown()
            closed.set()

        try:
            self.assertTrue(queue.submit("active", slow))
            self.assertTrue(started.wait(5))
            for i in range(16):
                self.assertTrue(queue.submit(str(i), lambda: calls.append("stale")))
            self.assertFalse(queue.submit("overflow", lambda: None))
            thread = threading.Thread(target=close)
            thread.start()
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with queue._lock:
                    if queue._closed:
                        self.assertFalse(queue._pending)
                        break
                time.sleep(0.001)
            else:
                self.fail("shutdown did not close the queue")
            # The active task cannot finish before release.
            self.assertFalse(closed.is_set())
            release.set()
            self.assertTrue(closed.wait(5))
            thread.join(5)
            self.assertEqual(calls, ["active"])
            self.assertEqual(replies, [])
        finally:
            release.set()
            queue.shutdown()
