"""One serial reader, a bounded removable backlog and explicit cancellation."""
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from threading import Lock


class RangeQueue:
    def __init__(self, deliver, limit=16):
        self._deliver = deliver
        self._limit = limit
        self._lock = Lock()
        self._pending = OrderedDict()
        self._active = None
        self._active_cancelled = False
        self._draining = False
        self._closed = False
        self._pool = ThreadPoolExecutor(1)

    def submit(self, token, task):
        """Return False rather than retain work beyond the pending limit."""
        with self._lock:
            if (self._closed or len(self._pending) >= self._limit
                    or token in self._pending or token == self._active):
                return False
            self._pending[token] = task
            if not self._draining:
                self._draining = True
                self._pool.submit(self._drain)
            return True

    def cancel(self, token):
        """Drop queued work; discard completion if work has already started."""
        with self._lock:
            self._pending.pop(token, None)
            if self._active == token:
                self._active_cancelled = True

    def _drain(self):
        while True:
            with self._lock:
                if not self._pending or self._closed:
                    self._draining = False
                    return
                token, task = self._pending.popitem(last=False)
                self._active = token
                self._active_cancelled = False
            try:
                result = task()
            except Exception:
                # The UI gets the normal failure result, never calendar contents
                # or a traceback from an unexpectedly malformed file.
                result = {"ok": False}
            with self._lock:
                current = not self._closed and not self._active_cancelled and self._active == token
                self._active = None
            if current:
                self._deliver(token, result)

    def stop(self):
        """Stop admissions and cancel all queued work without waiting."""
        with self._lock:
            self._closed = True
            self._pending.clear()
            self._active_cancelled = True

    def shutdown(self):
        """Discard the backlog and wait only for the already-running reader."""
        self.stop()
        self._pool.shutdown(wait=True, cancel_futures=True)
