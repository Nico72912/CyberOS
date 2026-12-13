// Animación de entrada de CyberOS (versión épica). Sale cada vez que se abre el escritorio y tras iniciar sesión.
// Un toque, clic o tecla la salta. Ajustes → Animación de entrada: completa / corta / desactivada.
// El sonido va apagado por defecto (botón 🔇/🔊 en la esquina).
(function () {
  var ls = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var mode = ls("mi_intro") || "full";
  var fresh; try { fresh = sessionStorage.getItem("cyb_intro"); sessionStorage.removeItem("cyb_intro"); } catch (e) {}
  if (mode === "off") return;
  var name = (fresh || ls("cyb_name") || "").trim();
  var reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var short = mode === "short" || reduce || ls("cyberos_potato") === "1";
  var T = short ? 1700 : 7200;

  var root = document.createElement("div");
  root.id = "cyb-intro";
  root.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#03041a;overflow:hidden;font-family:'Bricolage Grotesque',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;cursor:pointer;transition:opacity .7s ease,transform .7s cubic-bezier(.5,0,.8,.4)";
  root.innerHTML =
    '<canvas style="position:absolute;inset:0;width:100%;height:100%"></canvas>' +
    '<div id="ci-scan" style="position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px);mix-blend-mode:overlay"></div>' +
    '<div id="ci-vig" style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,10,.75))"></div>' +
    '<div id="ci-main" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:0 16px">' +
      '<div id="ci-logo" style="position:relative;width:132px;height:132px;opacity:0;transform:scale(.3)">' +
        '<svg viewBox="0 0 132 132" width="132" height="132" style="position:absolute;inset:0;overflow:visible">' +
          '<defs><linearGradient id="cig" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b4bff"/><stop offset="1" stop-color="#e03cf0"/></linearGradient></defs>' +
          '<polygon id="ci-hex2" points="66,-6 126,31 126,101 66,138 6,101 6,31" fill="none" stroke="rgba(160,120,255,.35)" stroke-width="1.5" stroke-dasharray="440" stroke-dashoffset="440"/>' +
          '<polygon id="ci-hex" points="66,3 120,34 120,98 66,129 12,98 12,34" fill="none" stroke="url(#cig)" stroke-width="3.5" stroke-linejoin="round" stroke-dasharray="400" stroke-dashoffset="400"/>' +
        '</svg>' +
        '<img src="cyberos-mark.svg" alt="" style="position:absolute;left:26px;top:26px;width:80px;height:80px;border-radius:22px;filter:drop-shadow(0 0 26px rgba(150,80,255,.95))">' +
      '</div>' +
      '<div id="ci-title" style="font-weight:800;font-size:clamp(44px,10vw,104px);letter-spacing:.05em;line-height:1;min-height:1em;color:#fff"></div>' +
      '<div id="ci-tag" style="font-size:clamp(13px,2.2vw,19px);color:#d7c9ff;letter-spacing:.32em;text-transform:uppercase;opacity:0"></div>' +
      '<div id="ci-sub" style="min-height:1.4em;font-size:clamp(15px,2.6vw,22px);color:#fff;letter-spacing:.04em;text-shadow:0 0 18px rgba(170,110,255,.9)"></div>' +
      '<div id="ci-barwrap" style="width:min(340px,76vw);opacity:0"><div style="height:4px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden"><div id="ci-bar" style="height:100%;width:0;background:linear-gradient(90deg,#5b4bff,#e03cf0,#ffd34d);box-shadow:0 0 16px #b44bff"></div></div>' +
        '<div style="display:flex;justify-content:space-between;margin-top:7px;font:600 11px ui-monospace,Menlo,monospace;color:#9aa3d8;letter-spacing:.1em"><span id="ci-st">INICIANDO</span><span id="ci-pc">0%</span></div></div>' +
    '</div>' +
    '<div id="ci-flash" style="position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none"></div>' +
    '<div style="position:absolute;bottom:12px;width:100%;text-align:center;font-size:12px;color:rgba(255,255,255,.35);pointer-events:none">Toca para saltar</div>' +
    '<button id="ci-snd" type="button" aria-label="Sonido" style="position:absolute;top:12px;right:12px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff;border-radius:99px;padding:6px 11px;font:13px system-ui;cursor:pointer">🔇</button>';
  document.documentElement.appendChild(root);

  var $ = function (s) { return root.querySelector(s); };
  var cv = $("canvas"), cx = cv.getContext("2d"), W, H, dpr = Math.min(window.devicePixelRatio || 1, 2);
  function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  size(); addEventListener("resize", size);
  var small = W < 700, N = short ? 90 : (small ? 220 : 420), stars = [], sparks = [], rings = [], done = false;
  function mk(s) { s = s || {}; s.a = Math.random() * 6.2832; s.d = Math.random() * .9 + .05; s.z = Math.random(); s.h = Math.random() < .55 ? 255 : (Math.random() < .5 ? 300 : 45); return s; }
  for (var i = 0; i < N; i++) stars.push(mk());
  var logo = $("#ci-logo"), hex = $("#ci-hex"), hex2 = $("#ci-hex2"), title = $("#ci-title"), tag = $("#ci-tag"), sub = $("#ci-sub"), bar = $("#ci-bar"), bw = $("#ci-barwrap"), st = $("#ci-st"), pc = $("#ci-pc"), flash = $("#ci-flash"), main = $("#ci-main");
  var TITLE = "CyberOS", TAG = "Tu escritorio · Tu mundo", SUB = name ? "Bienvenido, " + name : "Bienvenido", STATUS = ["INICIANDO NÚCLEO", "MONTANDO VENTANAS", "SINCRONIZANDO PARTIDAS", "AFINANDO GRÁFICOS", "LISTO"];
  var ease = function (x) { return x < 0 ? 0 : x > 1 ? 1 : 1 - Math.pow(1 - x, 3); };
  var seg = function (t, a, b) { return (t - a) / (b - a); };
  var hit = false, t0;

  // ---- sonido (opcional) ----
  var AC = null, snd = ls("mi_intro_sonido") === "1", sndNodes = [];
  function audioStart() {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume();
      var n = AC.currentTime, g = AC.createGain(); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(0.18, n + 2.3); g.gain.exponentialRampToValueAtTime(0.0001, n + 2.9); g.connect(AC.destination);
      var o = AC.createOscillator(), f = AC.createBiquadFilter(); o.type = "sawtooth"; o.frequency.setValueAtTime(60, n); o.frequency.exponentialRampToValueAtTime(900, n + 2.5);
      f.type = "lowpass"; f.frequency.setValueAtTime(300, n); f.frequency.exponentialRampToValueAtTime(5000, n + 2.5); o.connect(f); f.connect(g); o.start(n); o.stop(n + 3); sndNodes.push(o);
    } catch (e) {}
  }
  function boom() {
    try {
      if (!AC) return; var n = AC.currentTime, g = AC.createGain(), o = AC.createOscillator();
      g.gain.setValueAtTime(0.6, n); g.gain.exponentialRampToValueAtTime(0.0001, n + 1.4); o.type = "sine"; o.frequency.setValueAtTime(140, n); o.frequency.exponentialRampToValueAtTime(28, n + 1.2);
      o.connect(g); g.connect(AC.destination); o.start(n); o.stop(n + 1.5);
      var b = AC.createBuffer(1, AC.sampleRate * 0.6, AC.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      var s = AC.createBufferSource(), sg = AC.createGain(); sg.gain.value = 0.35; s.buffer = b; s.connect(sg); sg.connect(AC.destination); s.start(n);
    } catch (e) {}
  }
  var sb = $("#ci-snd");
  function sbDraw() { sb.textContent = snd ? "🔊" : "🔇"; }
  sbDraw();
  sb.addEventListener("click", function (e) {
    e.stopPropagation(); snd = !snd; try { localStorage.setItem("mi_intro_sonido", snd ? "1" : "0"); } catch (x) {} sbDraw();
    if (snd) { audioStart(); if (hit) boom(); }
  });
  if (snd && !short) audioStart();

  function burst(x, y) {
    for (var i = 0; i < (small ? 110 : 220); i++) {
      var a = Math.random() * 6.2832, v = 2 + Math.random() * (small ? 9 : 14);
      sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, h: Math.random() < .5 ? 270 + Math.random() * 40 : 40 + Math.random() * 15, w: 1 + Math.random() * 2.2 });
    }
    rings.push(0, 0.12, 0.26);
  }

  function frame(now) {
    if (done) return;
    var t = (now - t0) / 1000;
    var lr = logo.getBoundingClientRect(), lx = lr.left + lr.width / 2, ly = lr.top + lr.height / 2, R = Math.hypot(W, H) / 2;
    var speed = short ? .01 : (t < 2.6 ? .002 + Math.pow(t / 2.6, 2.2) * .06 : t < 6 ? .013 : .013 + Math.pow(seg(t, 6, 6.8), 2) * .5);
    cx.globalCompositeOperation = "source-over"; cx.fillStyle = "rgba(3,4,26,.27)"; cx.fillRect(0, 0, W, H);

    if (!short) {
      // nebulosas que derivan
      cx.globalCompositeOperation = "lighter";
      var nb = ease(seg(t, .3, 2));
      [[.3, .35, 280, 90, 120], [.72, .62, 300, 330, 150], [.5, .5, 45, 260, 90]].forEach(function (c, i) {
        var px = W * (c[0] + Math.sin(t * .4 + i * 2) * .06), py = H * (c[1] + Math.cos(t * .33 + i) * .06), r = Math.max(W, H) * (.28 + i * .04);
        var g = cx.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, "hsla(" + c[2] + ",90%,55%," + (.1 * nb) + ")"); g.addColorStop(1, "hsla(" + c[2] + ",90%,55%,0)");
        cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      });
      // suelo de rejilla en perspectiva
      var gf = ease(seg(t, 1.4, 2.6)) * (1 - ease(seg(t, 6, 6.5))), hz = H * .64;
      if (gf > 0) {
        cx.strokeStyle = "rgba(190,110,255," + (.4 * gf) + ")"; cx.lineWidth = 1;
        for (var k = 0; k < 14; k++) { var p = ((k + (t * 1.4 % 1)) / 14), yy = hz + (H - hz) * p * p; cx.beginPath(); cx.moveTo(0, yy); cx.lineTo(W, yy); cx.stroke(); }
        for (var j = -14; j <= 14; j++) { cx.beginPath(); cx.moveTo(W / 2 + j * 14, hz); cx.lineTo(W / 2 + j * W * .16, H); cx.stroke(); }
        var hg = cx.createLinearGradient(0, hz - 40, 0, hz + 30); hg.addColorStop(0, "rgba(220,140,255,0)"); hg.addColorStop(.5, "rgba(220,140,255," + (.22 * gf) + ")"); hg.addColorStop(1, "rgba(220,140,255,0)");
        cx.fillStyle = hg; cx.fillRect(0, hz - 40, W, 70);
      }
    }
    // estrellas
    cx.globalCompositeOperation = "source-over";
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], r0 = s.d * s.d * R * (.05 + s.z), r1 = r0 + (r0 * speed * 14 + 1);
      cx.strokeStyle = "hsla(" + s.h + ",90%," + (62 + s.z * 30) + "%," + (.35 + s.z * .65) + ")"; cx.lineWidth = .6 + s.z * 1.7;
      cx.beginPath(); cx.moveTo(W / 2 + Math.cos(s.a) * r0, H / 2 + Math.sin(s.a) * r0); cx.lineTo(W / 2 + Math.cos(s.a) * r1, H / 2 + Math.sin(s.a) * r1); cx.stroke();
      s.d += speed * (.4 + s.z); if (s.d > 1.05) { mk(s); s.d = .02; }
    }
    if (!short) {
      // halo del logo
      var hl = ease(seg(t, 1.6, 2.8)) * .3, g2 = cx.createRadialGradient(lx, ly, 0, lx, ly, R * .6); g2.addColorStop(0, "rgba(130,80,255," + hl + ")"); g2.addColorStop(1, "rgba(130,80,255,0)");
      cx.globalCompositeOperation = "lighter"; cx.fillStyle = g2; cx.fillRect(0, 0, W, H);
      // órbitas con partículas
      var oa = ease(seg(t, 2, 2.8)) * (1 - ease(seg(t, 6, 6.4)));
      if (oa > 0) for (var o = 0; o < 3; o++) {
        var rad = 84 + o * 26, ang = t * (1.6 - o * .35) * (o % 2 ? -1 : 1) + o * 2, ox = lx + Math.cos(ang) * rad, oy = ly + Math.sin(ang) * rad * .42;
        for (var tr = 0; tr < 7; tr++) { var a2 = ang - tr * .09 * (o % 2 ? -1 : 1); cx.fillStyle = "hsla(" + (270 + o * 30) + ",95%,70%," + (oa * (1 - tr / 7) * .9) + ")"; cx.beginPath(); cx.arc(lx + Math.cos(a2) * rad, ly + Math.sin(a2) * rad * .42, 3.2 - tr * .35, 0, 6.2832); cx.fill(); }
      }
      // impacto
      if (t > 2.9 && !hit) { hit = true; burst(lx, ly); if (snd) boom(); }
      for (var q = 0; q < rings.length; q++) {
        var rp = (t - 2.9 - rings[q]) / 1.3; if (rp < 0 || rp > 1) continue;
        cx.strokeStyle = "hsla(" + (280 + q * 20) + ",95%,70%," + (1 - rp) * .85 + ")"; cx.lineWidth = 4 * (1 - rp) + 1; cx.beginPath(); cx.arc(lx, ly, 30 + ease(rp) * R * 1.05, 0, 6.2832); cx.stroke();
      }
      for (var z = sparks.length - 1; z >= 0; z--) {
        var sp = sparks[z]; sp.x += sp.vx; sp.y += sp.vy; sp.vx *= .975; sp.vy = sp.vy * .975 + .09; sp.l -= .011;
        if (sp.l <= 0) { sparks.splice(z, 1); continue; }
        cx.strokeStyle = "hsla(" + sp.h + ",100%,68%," + sp.l + ")"; cx.lineWidth = sp.w * sp.l + .3; cx.beginPath(); cx.moveTo(sp.x, sp.y); cx.lineTo(sp.x - sp.vx * 2.2, sp.y - sp.vy * 2.2); cx.stroke();
      }
      cx.globalCompositeOperation = "source-over";
    }

    // textos / logo
    var a = short ? ease(seg(t, 0, .5)) : ease(seg(t, 1.6, 2.7));
    logo.style.opacity = a; logo.style.transform = "scale(" + (.3 + a * .7) + ") rotate(" + ((1 - a) * -200) + "deg)";
    hex.style.strokeDashoffset = 400 * (1 - (short ? a : ease(seg(t, 1.6, 2.8)))); hex2.style.strokeDashoffset = 440 * (1 - (short ? a : ease(seg(t, 1.9, 3.1))));
    var tn = short ? TITLE.length * ease(seg(t, .3, .8)) : TITLE.length * seg(t, 2.95, 3.75);
    tn = Math.max(0, Math.min(TITLE.length, Math.floor(tn))); if (title.textContent.length !== tn) title.textContent = TITLE.slice(0, tn);
    // aberración cromática + temblor tras el impacto
    var since = t - 2.9, amp = short ? 0 : (since > 0 && since < 1.6 ? Math.pow(1 - since / 1.6, 2) : 0);
    var j2 = amp * 7 * (Math.random() < .6 ? 1 : 0);
    title.style.textShadow = (-j2) + "px 0 rgba(255,40,100,.9)," + j2 + "px 0 rgba(0,230,255,.9),0 0 36px rgba(140,90,255,.7)";
    main.style.transform = amp > 0 ? "translate(" + ((Math.random() - .5) * amp * 16) + "px," + ((Math.random() - .5) * amp * 16) + "px)" : "";
    var tg = short ? 0 : ease(seg(t, 3.8, 4.5)); tag.style.opacity = tg; tag.style.letterSpacing = (.32 + (1 - tg) * .5) + "em"; if (!tag.textContent) tag.textContent = TAG;
    var sn = short ? SUB.length * ease(seg(t, .6, 1.1)) : SUB.length * seg(t, 4.2, 5);
    sn = Math.max(0, Math.min(SUB.length, Math.floor(sn))); if (sub.textContent.length !== sn) sub.textContent = SUB.slice(0, sn);
    if (!short) {
      bw.style.opacity = ease(seg(t, 4.8, 5.1)); var pr = ease(seg(t, 4.9, 6.2)); bar.style.width = (pr * 100) + "%"; pc.textContent = Math.round(pr * 100) + "%";
      st.textContent = STATUS[Math.min(STATUS.length - 1, Math.floor(pr * STATUS.length * .999))];
      if (t > 6) { var f = seg(t, 6, 6.6); flash.style.opacity = f < 1 ? f * .95 : Math.max(0, .95 - (f - 1) * 2.5); }
    }
    if (t * 1000 >= T) return finish();
    requestAnimationFrame(frame);
  }
  function finish() {
    if (done) return; done = true;
    try { sndNodes.forEach(function (o) { try { o.stop(); } catch (e) {} }); if (AC) setTimeout(function () { try { AC.close(); } catch (e) {} }, 1600); } catch (e) {}
    root.style.opacity = "0"; root.style.transform = short ? "none" : "scale(1.5)";
    setTimeout(function () { root.remove(); removeEventListener("resize", size); }, 800);
  }
  root.addEventListener("click", finish); addEventListener("keydown", finish, { once: true });
  setTimeout(finish, T + 2500);
  requestAnimationFrame(function (n) { t0 = n; frame(n); });
})();
