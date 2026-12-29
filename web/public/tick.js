// A steady clock for the lesson recorder: a page's own timers slow down when the teacher switches to another window to share it.
setInterval(() => postMessage(0), 100);
