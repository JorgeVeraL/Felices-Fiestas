
/* EFECTO — mensaje del anfitrión.
   1) Reproduce assets/audio/anfitrion si existe.
   2) Si no existe, utiliza síntesis de voz en español.
   3) Controla reproducción, pausa y finalización.
   4) Atenúa la música navideña mientras habla.
   5) No muestra líneas de texto ni interactúa con el burrito.
*/

window.App = window.App || {};
App.Effects = App.Effects || {};

App.Effects.HostAudio = function (opts, audioEl, cb) {
  var self = this;

  opts = opts || {};
  cb = cb || {};

  var lines = Array.isArray(opts.lineas) ? opts.lineas : [];
  var files = Array.isArray(opts.archivos) ? opts.archivos : [];

  var hasFile = null;
  var token = 0;
  var voice = null;
  var fallbackStarted = false;

  var tts =
    ("speechSynthesis" in window) &&
    ("SpeechSynthesisUtterance" in window);

  this.playing = false;

  /* =========================================
     VOCES DISPONIBLES
  ========================================= */

  function pickVoice() {
    if (!tts) return;

    var vs = speechSynthesis.getVoices() || [];
    var want = (opts.idioma || "es-MX").toLowerCase();

    voice =
      vs.filter(function (v) {
        return v.lang.toLowerCase() === want;
      })[0] ||
      vs.filter(function (v) {
        return v.lang.toLowerCase().indexOf("es") === 0;
      })[0] ||
      null;
  }

  if (tts) {
    pickVoice();

    if (speechSynthesis.addEventListener) {
      speechSynthesis.addEventListener(
        "voiceschanged",
        pickVoice
      );
    } else {
      speechSynthesis.onvoiceschanged = pickVoice;
    }
  }

  /* =========================================
     DISPONIBILIDAD
  ========================================= */

  this.available = function () {
    return hasFile !== false || (tts && lines.length > 0);
  };

  /* =========================================
     ARCHIVOS DE AUDIO
  ========================================= */

  var types = {
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    ogg: "audio/ogg",
    webm: "audio/webm"
  };

  if (!audioEl) {
    console.error("HostAudio: no se proporcionó un elemento de audio.");
    hasFile = false;
    return;
  }

  files.forEach(function (src, i) {
    var s = document.createElement("source");

    s.src = src;

    var extension = src
      .split("?")[0]
      .split(".")
      .pop()
      .toLowerCase();

    s.type = types[extension] || "";

    audioEl.appendChild(s);
  });

  audioEl.addEventListener("loadedmetadata", function () {
    hasFile = true;

    if (cb.onReady) {
      cb.onReady(true);
    }
  });

  audioEl.addEventListener("canplay", function () {
    hasFile = true;

    if (cb.onReady) {
      cb.onReady(true);
    }
  });

  audioEl.addEventListener("error", function () {
    if (hasFile !== true) {
      hasFile = false;

      if (cb.onReady) {
        cb.onReady(self.available());
      }
    }
  });

  audioEl.addEventListener("ended", function () {
    finish();
  });

  try {
    audioEl.load();
  } catch (e) {
    hasFile = false;
  }

  /* =========================================
     SÍNTESIS DE VOZ
  ========================================= */

  function speakFrom(i, t) {
    if (!self.playing || t !== token) return;

    if (i >= lines.length) {
      finish();
      return;
    }

    var u = new SpeechSynthesisUtterance(lines[i]);

    u.lang = voice
      ? voice.lang
      : (opts.idioma || "es-MX");

    if (voice) {
      u.voice = voice;
    }

    u.rate = opts.velocidad || 0.95;
    u.pitch = 1.05;

    u.onend = function () {
      if (!self.playing || t !== token) return;

      setTimeout(function () {
        speakFrom(i + 1, t);
      }, 300);
    };

    u.onerror = function () {
      if (self.playing && t === token) {
        finish();
      }
    };

    speechSynthesis.speak(u);
  }

  /* =========================================
     ATENUACIÓN DE MÚSICA
  ========================================= */

  function duckMusic(on) {
    if (typeof cb.onDuck === "function") {
      cb.onDuck(on);
    }

    if (on && typeof cb.onStart === "function") {
      cb.onStart();
    }

    if (!on && typeof cb.onEnd === "function") {
      cb.onEnd();
    }
  }

  /* =========================================
     FINALIZAR REPRODUCCIÓN
  ========================================= */

  function finish() {
    if (!self.playing) return;

    self.playing = false;
    token++;

    try {
      audioEl.pause();
    } catch (e) {}

    if (tts) {
      try {
        speechSynthesis.cancel();
      } catch (e) {}
    }

    fallbackStarted = false;

    // Restaurar música.
    duckMusic(false);

    if (cb.onFinished) {
      cb.onFinished();
    }
  }

  this.stop = finish;

  /* =========================================
     REPRODUCIR MENSAJE
  ========================================= */

  this.toggle = function () {
    if (this.playing) {
      finish();
      return;
    }

    if (!this.available()) {
      if (cb.onError) {
        cb.onError("No hay audio ni voz disponible.");
      }
      return;
    }

    this.playing = true;
    token++;

    var t = token;

    fallbackStarted = false;

    // Atenuar música al comenzar.
    duckMusic(true);

    if (cb.onPlaying) {
      cb.onPlaying();
    }

    /* Intentar reproducir archivo. */
    if (hasFile !== false && files.length > 0) {
      try {
        audioEl.currentTime = 0;
      } catch (e) {}

      var p;

      try {
        p = audioEl.play();
      } catch (e) {
        startFallback(t);
        return;
      }

      if (p && p.catch) {
        p.catch(function () {
          if (self.playing && t === token) {
            startFallback(t);
          }
        });
      }

    } else {
      startFallback(t);
    }
  };

  /* =========================================
     RESPALDO DE VOZ SINTÉTICA
  ========================================= */

  function startFallback(t) {
    if (!self.playing || t !== token || fallbackStarted) {
      return;
    }

    fallbackStarted = true;

    try {
      audioEl.pause();
      audioEl.currentTime = 0;
    } catch (e) {}

    if (tts && lines.length > 0) {
      try {
        speechSynthesis.cancel();
        speakFrom(0, t);
      } catch (e) {
        finish();
      }
    } else {
      finish();
    }
  }
};
