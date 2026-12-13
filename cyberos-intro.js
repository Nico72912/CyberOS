// Animación de entrada de CyberOS: se muestra una vez justo después de iniciar sesión (login.html deja la marca cyb_intro).
// Un toque, clic o tecla la salta. Con "reducir movimiento" o modo rendimiento se muestra una versión corta.
(function () {
  var name; try { name = sessionStorage.getItem("cyb_intro"); sessionStorage.removeItem("cyb_intro"); } catch (e) {}
  if (!name) return;
  var reduce = false, lite = false;
  try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  try { lite = localStorage.getItem("cyberos_potato") === "1"; } catch (e) {}
  var short = reduce || lite, T = short ? 1500 : 5600;

  var root = document.createElement("div");
  root.id = "cyb-intro";
  root.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#04051a;overflow:hidden;font-family:'Bricolage Grotesque',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;cursor:pointer;transition:opacity .6s ease,transform .6s cubic-bezier(.5,0,.8,.4)";
  root.innerHTML =
    '<canvas style="position:absolute;inset:0;width:100%;height:100%"></canvas>' +
    '<div id="ci-flash" style="position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none"></div>' +
    '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;text-align:center">' +
      '<div id="ci-logo" style="position:relative;width:132px;height:132px;opacity:0;transform:scale(.4)">' +
        '<svg viewBox="0 0 132 132" width="132" height="132" style="position:absolute;inset:0;overflow:visible">' +
          '<defs><linearGradient id="cig" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b4bff"/><stop offset="1" stop-color="#e03cf0"/></linearGradient></defs>' +
          '<polygon id="ci-hex" points="66,3 120,34 120,98 66,129 12,98 12,34" fill="none" stroke="url(#cig)" stroke-width="3" stroke-linejoin="round" stroke-dasharray="400" stroke-dashoffset="400"/>' +
        '</svg>' +
        '<img src="cyberos-mark.svg" alt="" style="position:absolute;left:26px;top:26px;width:80px;height:80px;border-radius:22px;filter:drop-shadow(0 0 22px rgba(150,80,255,.9))">' +
      '</div>' +
      '<div id="ci-title" style="font-weight:800;font-size:clamp(40px,9vw,92px);letter-spacing:.04em;line-height:1;text-shadow:0 0 40px rgba(130,90,255,.8)"></div>' +
      '<div id="ci-sub" style="min-height:1.4em;font-size:clamp(14px,2.4vw,20px);color:#b9bdf0;letter-spacing:.08em"></div>' +
      '<div style="width:min(300px,70vw);height:3px;background:rgba(255,255,255,.12);border-radius:3px;overflow:hidden;opacity:0" id="ci-barwrap"><div id="ci-bar" style="height:100%;width:0;background:linear-gradient(90deg,#5b4bff,#e03cf0);box-shadow:0 0 14px #b44bff"></div></div>' +
    '</div>' +
    '<div style="position:absolute;bottom:14px;width:100%;text-align:center;font-size:12px;color:rgba(255,255,255,.35)">Toca para saltar</div>';
  document.documentElement.appendChild(root);

  var cv = root.querySelector("canvas"), cx = cv.getContext("2d"), W, H, dpr = Math.min(window.devicePixelRatio || 1, 2);
  function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  size(); addEventListener("resize", size);
  var N = short ? 90 : (W < 700 ? 200 : 380), stars = [];
  function mk(s) { s = s || {}; s.a = Math.random() * 6.2832; s.d = Math.random() * 0.9 + 0.05; s.z = Math.random(); s.h = Math.random() < .5 ? 255 : 300; return s; }
  for (var i = 0; i < N; i++) stars.push(mk());

  var t0 = performance.now(), done = false, rings = [], typed = 0, subTxt = "Bienvenido, " + name, TITLE = "CyberOS";
  var $ = function (s) { return root.querySelector(s); };
  var logo = $("#ci-logo"), hex = $("#ci-hex"), title = $("#ci-title"), sub = $("#ci-sub"), bar = $("#ci-bar"), bw = $("#ci-barwrap"), flash = $("#ci-flash");
  var ease = function (x) { return x < 0 ? 0 : x > 1 ? 1 : 1 - Math.pow(1 - x, 3); };
  var seg = function (t, a, b) { return (t - a) / (b - a); };

  function frame(now) {
    if (done) return;
    var t = (now - t0) / 1000, k = short ? t / 1.5 : t / 5.6;
    // fases (en segundos, escala larga): 0-2.2 hiperespacio, 1.5-2.8 logo, 2.6-3.8 título, 3.6-4.8 barra, 4.8-5.6 salto
    var speed = short ? 0.01 : (t < 2.2 ? 0.002 + Math.pow(t / 2.2, 2.2) * 0.07 : t < 4.6 ? 0.012 : 0.012 + Math.pow(seg(t, 4.6, 5.4), 2) * 0.35);
    cx.fillStyle = "rgba(4,5,26,0.28)"; cx.fillRect(0, 0, W, H);
    var cxm = W / 2, cym = H / 2, R = Math.hypot(W, H) / 2;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], r0 = s.d * s.d * R * (0.05 + s.z), r1 = r0 + (r0 * speed * 14 + 1);
      var x0 = cxm + Math.cos(s.a) * r0, y0 = cym + Math.sin(s.a) * r0, x1 = cxm + Math.cos(s.a) * r1, y1 = cym + Math.sin(s.a) * r1;
      cx.strokeStyle = "hsla(" + s.h + ",90%," + (60 + s.z * 30) + "%," + (0.35 + s.z * .65) + ")"; cx.lineWidth = 0.6 + s.z * 1.6;
      cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
      s.d += speed * (0.4 + s.z); if (s.d > 1.05) mk(s), s.d = 0.02;
    }
    if (!short) {
      var g = cx.createRadialGradient(cxm, cym, 0, cxm, cym, R * 0.7);
      var glow = ease(seg(t, 1.2, 2.6)) * 0.35;
      g.addColorStop(0, "rgba(120,70,255," + glow + ")"); g.addColorStop(1, "rgba(120,70,255,0)");
      cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      if (t > 2.3 && !rings.fired) { rings.fired = 1; rings.push(2.3, 2.45); }
      for (var j = 0; j < rings.length; j++) {
        var p = (t - rings[j]) / 1.1; if (p < 0 || p > 1) continue;
        cx.strokeStyle = "rgba(190,120,255," + (1 - p) * 0.8 + ")"; cx.lineWidth = 3 * (1 - p) + 1;
        cx.beginPath(); cx.arc(cxm, cym, 40 + p * R * 0.9, 0, 6.2832); cx.stroke();
      }
    }
    var a = short ? ease(seg(t, 0, .5)) : ease(seg(t, 1.5, 2.4));
    logo.style.opacity = a; logo.style.transform = "scale(" + (0.4 + a * 0.6) + ") rotate(" + ((1 - a) * -25) + "deg)";
    hex.style.strokeDashoffset = 400 * (1 - (short ? a : ease(seg(t, 1.5, 2.6))));
    var tn = short ? TITLE.length * ease(seg(t, .3, .8)) : TITLE.length * seg(t, 2.6, 3.4);
    tn = Math.max(0, Math.min(TITLE.length, Math.floor(tn)));
    if (tn !== typed) { typed = tn; title.textContent = TITLE.slice(0, tn); }
    if (!short && t > 2.6 && t < 3.6 && Math.random() < 0.35) title.style.transform = "translate(" + (Math.random() * 6 - 3) + "px," + (Math.random() * 2 - 1) + "px)"; else title.style.transform = "";
    var sn = short ? subTxt.length * ease(seg(t, .5, 1)) : subTxt.length * seg(t, 3.3, 4.1);
    sn = Math.max(0, Math.min(subTxt.length, Math.floor(sn))); sub.textContent = subTxt.slice(0, sn);
    if (!short) { bw.style.opacity = ease(seg(t, 3.5, 3.8)); bar.style.width = (ease(seg(t, 3.6, 4.8)) * 100) + "%"; }
    if (!short && t > 4.6) { var f = seg(t, 4.6, 5.0); flash.style.opacity = f < 1 ? f * 0.9 : Math.max(0, 0.9 - (f - 1) * 3); }
    if (t * 1000 >= T) return finish();
    requestAnimationFrame(frame);
  }
  function finish() {
    if (done) return; done = true;
    root.style.opacity = "0"; root.style.transform = short ? "none" : "scale(1.35)";
    setTimeout(function () { root.remove(); removeEventListener("resize", size); }, 700);
  }
  root.addEventListener("click", finish); addEventListener("keydown", finish, { once: true });
  setTimeout(finish, T + 2500);
  requestAnimationFrame(function (n) { t0 = n; frame(n); });
})();
