
/* EFECTO — música navideña
   1) Si opts.archivo tiene un MP3, lo reproduce.
   2) Si no, genera un villancico con Web Audio.
   3) Permite bajar el volumen durante el mensaje del anfitrión.
   4) Utiliza GainNode para controlar también los MP3 en iOS.
*/

window.App = window.App || {};
App.Effects = App.Effects || {};

App.Effects.Music = function (opts) {
  var self = this;

  opts = opts || {};

  // Audio generado
  var ctx = null;
  var master = null;
  var noiseBuf = null;
  var timer = null;

  // Audio MP3
  var audioEl = null;
  var fileCtx = null;
  var fileGain = null;
  var fileSource = null;

  this.playing = false;
  var ducked = false;

  // Configuración
  var volume = Number(opts.volumen);
  if (!Number.isFinite(volume)) volume = 0.35;
  volume = Math.max(0, Math.min(1, volume));

  var DUCK_LEVEL = 0.15;

  var BPM = 138;
  var BEAT = 60 / BPM;

  var N = {
    C: 261.63,
    D: 293.66,
    E: 329.63,
    F: 349.23,
    G: 392.0,
    A: 440.0
  };

  var MELODY = [
    "E", "E", "E:2", "E", "E", "E:2",
    "E", "G", "C", "D", "E:4",
    "F", "F", "F", "F", "F",
    "E", "E", "E", "E", "D", "D",
    "E", "D:2", "G:2",
    "E", "E", "E:2", "E", "E", "E:2",
    "E", "G", "C", "D", "E:4",
    "F", "F", "F", "F", "F",
    "E", "E", "E", "G", "G", "F",
    "D", "C:4"
  ];

  function currentVolume() {
    return ducked ? volume * DUCK_LEVEL : volume;
  }

  /* =========================================
     MÚSICA GENERADA CON WEB AUDIO
  ========================================= */

  function setup() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    try {
      ctx = new AC();

      master = ctx.createGain();
      master.gain.value = 0;

      var delay = ctx.createDelay();
      delay.delayTime.value = BEAT * 0.75;

      var fb = ctx.createGain();
      fb.gain.value = 0.28;

      var wet = ctx.createGain();
      wet.gain.value = 0.35;

      master.connect(ctx.destination);

      master.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(ctx.destination);

      var len = Math.floor(ctx.sampleRate * 0.1);

      noiseBuf = ctx.createBuffer(
        1,
        len,
        ctx.sampleRate
      );

      var d = noiseBuf.getChannelData(0);

      for (var i = 0; i < len; i++) {
        d[i] = Math.random() * 2 - 1;
      }

      return true;
    } catch (e) {
      console.error("Error al configurar música:", e);
      return false;
    }
  }

  /* =========================================
     MP3 CON WEB AUDIO
  ========================================= */

  function setupFileAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;

    if (!AC || !audioEl) return false;

    try {
      if (!fileCtx) {
        fileCtx = new AC();

        fileGain = fileCtx.createGain();
        fileGain.gain.value = currentVolume();

        // Una fuente por elemento de audio.
        fileSource = fileCtx.createMediaElementSource(audioEl);

        fileSource.connect(fileGain);
        fileGain.connect(fileCtx.destination);

        // El volumen se controla desde GainNode.
        audioEl.volume = 1;
      }

      if (fileCtx.state === "suspended") {
        fileCtx.resume().catch(function (e) {
          console.warn("No se pudo reanudar el audio:", e);
        });
      }

      return true;

    } catch (e) {
      console.warn("Web Audio para MP3 no disponible:", e);
      return false;
    }
  }

  function setFileVolume(value) {
    if (fileGain && fileCtx) {
      var now = fileCtx.currentTime;

      fileGain.gain.cancelScheduledValues(now);

      fileGain.gain.setTargetAtTime(
        value,
        now,
        0.08
      );

    } else if (audioEl) {
      // Alternativa para navegadores sin Web Audio.
      audioEl.volume = value;
    }
  }

  /* =========================================
     INSTRUMENTOS
  ========================================= */

  function note(freq, t, dur) {
    var o1 = ctx.createOscillator();
    var o2 = ctx.createOscillator();
    var g = ctx.createGain();

    o1.type = "triangle";
    o1.frequency.value = freq;

    o2.type = "sine";
    o2.frequency.value = freq * 2;

    var g2 = ctx.createGain();
    g2.gain.value = 0.35;

    g.gain.setValueAtTime(0.0001, t);

    g.gain.exponentialRampToValueAtTime(
      0.5,
      t + 0.01
    );

    g.gain.exponentialRampToValueAtTime(
      0.0001,
      t + Math.max(dur * 1.6, 0.5)
    );

    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(master);

    o1.start(t);
    o2.start(t);

    o1.stop(t + dur * 1.8 + 0.3);
    o2.stop(t + dur * 1.8 + 0.3);
  }

  function bell(t) {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;

    var f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 7000;
    f.Q.value = 3;

    var g = ctx.createGain();

    g.gain.setValueAtTime(0.0001, t);

    g.gain.exponentialRampToValueAtTime(
      0.12,
      t + 0.005
    );

    g.gain.exponentialRampToValueAtTime(
      0.0001,
      t + 0.09
    );

    s.connect(f);
    f.connect(g);
    g.connect(master);

    s.start(t);
  }

  /* =========================================
     PROGRAMACIÓN DEL VILLANCICO
  ========================================= */

  function schedule() {
    if (!ctx || !self.playing) return;

    var t = ctx.currentTime + 0.15;
    var total = 0;

    MELODY.forEach(function (tok) {
      var p = tok.split(":");
      var beats = p[1] ? Number(p[1]) : 1;

      note(
        N[p[0]],
        t + total * BEAT,
        beats * BEAT * 0.9
      );

      total += beats;
    });

    for (var b = 0; b < total; b += 1) {
      bell(t + b * BEAT);
    }

    // Bajo suave al inicio de cada compás.
    for (var m = 0; m < total; m += 4) {
      note(
        m % 8 === 0 ? N.C / 2 : N.G / 2,
        t + m * BEAT,
        BEAT * 2
      );
    }

    timer = setTimeout(function () {
      if (self.playing) {
        schedule();
      }
    }, (total * BEAT + 2.2) * 1000);
  }

  /* =========================================
     INICIAR REPRODUCCIÓN
  ========================================= */

  this.start = function () {
    if (this.playing) return;

    // Reproducción de archivo MP3.
    if (opts.archivo) {
      if (!audioEl) {
        audioEl = new Audio(opts.archivo);
        audioEl.loop = true;
        audioEl.preload = "auto";
        audioEl.setAttribute("playsinline", "");
      }

      var useWebAudio = setupFileAudio();

      if (useWebAudio) {
        setFileVolume(currentVolume());
      } else {
        audioEl.volume = currentVolume();
      }

      var promise = audioEl.play();

      this.playing = true;

      if (promise && promise.catch) {
        promise.catch(function (e) {
          self.playing = false;
          console.warn("No se pudo reproducir la música:", e);
        });
      }

      return;
    }

    // Música generada.
    if (!ctx && !setup()) return;

    if (ctx.state === "suspended") {
      ctx.resume();
    }

    master.gain.cancelScheduledValues(ctx.currentTime);

    master.gain.linearRampToValueAtTime(
      currentVolume(),
      ctx.currentTime + 1.2
    );

    this.playing = true;

    schedule();
  };

  /* =========================================
     DETENER REPRODUCCIÓN
  ========================================= */

  this.stop = function () {
    if (!this.playing) return;

    this.playing = false;

    clearTimeout(timer);

    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = 0;
      return;
    }

    if (ctx) {
      var oldCtx = ctx;
      var oldMaster = master;

      ctx = null;
      master = null;
      noiseBuf = null;

      oldMaster.gain.cancelScheduledValues(
        oldCtx.currentTime
      );

      oldMaster.gain.linearRampToValueAtTime(
        0,
        oldCtx.currentTime + 0.4
      );

      setTimeout(function () {
        oldCtx.close().catch(function () {});
      }, 600);
    }
  };

  /* =========================================
     ATENUAR / RESTAURAR VOLUMEN
  ========================================= */

  this.duck = function (on) {
    ducked = !!on;

    var v = currentVolume();

    // MP3.
    if (audioEl) {
      setFileVolume(v);
    }

    // Música generada.
    if (ctx && master && this.playing) {
      master.gain.cancelScheduledValues(
        ctx.currentTime
      );

      master.gain.linearRampToValueAtTime(
        v,
        ctx.currentTime + 0.5
      );
    }
  };

  /* =========================================
     ALTERNAR REPRODUCCIÓN
  ========================================= */

  this.toggle = function () {
    if (this.playing) {
      this.stop();
    } else {
      this.start();
    }

    return this.playing;
  };

};
