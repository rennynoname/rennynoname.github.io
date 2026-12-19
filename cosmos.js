// cosmos.js: a lensable starfield and a "where are you" odometer.
//
// 1. Starfield. Faint stars sit behind the page. The cursor (or a finger) is an
//    invisible point mass: each star's light is bent by the standard point-lens
//    equations, so stars near it split into two images, stretch into arcs, and
//    form an Einstein ring when the cursor sits right on top of one. Lensing
//    conserves surface brightness, so images are stretched, not brightened.
//
// 2. Odometer. A footer line counting how far the visitor has travelled since
//    the page opened, in a reference frame they can change by clicking.

(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia &&
    window.matchMedia('(pointer: fine)').matches;

  // ---------------------------------------------------------------- starfield

  var canvas = document.createElement('canvas');
  canvas.className = 'cosmos-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(canvas, document.body.firstChild);
  var ctx = canvas.getContext('2d');

  var W = 0, H = 0, dpr = 1;
  var stars = [];

  // Warm whites to match the site's palette, with the odd blue or amber star.
  var palette = [
    [236, 231, 225], [236, 231, 225], [236, 231, 225], [236, 231, 225],
    [214, 222, 240], [240, 214, 186]
  ];

  function makeStars() {
    var count = Math.min(420, Math.round((W * H) / 3800));
    stars = [];
    for (var i = 0; i < count; i++) {
      var big = Math.random() < 0.06;
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: big ? 1.1 + Math.random() * 0.6 : 0.35 + Math.random() * 0.7,
        a: big ? 0.55 + Math.random() * 0.3 : 0.18 + Math.random() * 0.4,
        c: palette[(Math.random() * palette.length) | 0],
        tw: 0.4 + Math.random() * 1.4,   // twinkle speed
        ph: Math.random() * Math.PI * 2  // twinkle phase
      });
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeStars();
    if (reduceMotion) draw(0);
  }

  // Lens state: position eases toward the pointer, strength fades in and out.
  var lens = { x: -9999, y: -9999, tx: -9999, ty: -9999, s: 0, ts: 0 };
  var EINSTEIN_RADIUS = finePointer ? 64 : 80; // px at full strength

  function setTarget(x, y) {
    lens.tx = x; lens.ty = y; lens.ts = 1;
    if (lens.s < 0.02) { lens.x = x; lens.y = y; } // appear where the pointer is
  }

  window.addEventListener('pointermove', function (e) { setTarget(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('pointerdown', function (e) { setTarget(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') lens.ts = 0; }, { passive: true });
  window.addEventListener('pointercancel', function () { lens.ts = 0; }, { passive: true });
  document.addEventListener('mouseleave', function () { lens.ts = 0; });
  window.addEventListener('blur', function () { lens.ts = 0; });

  function drawStar(x, y, rTan, rRad, angle, alpha, c) {
    ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha.toFixed(3) + ')';
    ctx.beginPath();
    if (Math.abs(rTan - rRad) < 0.15) {
      ctx.arc(x, y, rTan, 0, Math.PI * 2);
    } else {
      ctx.ellipse(x, y, rRad, rTan, angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);

    var thetaE = EINSTEIN_RADIUS * lens.s;
    var lensing = thetaE > 0.5;
    var thetaE2 = thetaE * thetaE;
    var scroll = reduceMotion ? 0 : window.scrollY * 0.08; // gentle parallax

    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      var x = st.x;
      var y = ((st.y - scroll) % H + H) % H;
      var tw = reduceMotion ? 1 : 0.75 + 0.25 * Math.sin(t * 0.001 * st.tw + st.ph);
      var alpha = st.a * tw;

      if (!lensing) {
        drawStar(x, y, st.r, st.r, 0, alpha, st.c);
        continue;
      }

      // Source position relative to the lens.
      var dx = x - lens.x, dy = y - lens.y;
      var b = Math.sqrt(dx * dx + dy * dy);
      if (b < 0.5) { dx = 0.5; dy = 0; b = 0.5; }
      var ux = dx / b, uy = dy / b;
      var angle = Math.atan2(uy, ux); // radial direction

      // Point lens: theta = (beta +/- sqrt(beta^2 + 4 thetaE^2)) / 2
      var root = Math.sqrt(b * b + 4 * thetaE2);
      var images = [(b + root) / 2, (b - root) / 2]; // primary, secondary (opposite side)

      for (var k = 0; k < 2; k++) {
        var th = images[k];
        // Tangential stretch = theta / beta; radial = d(theta)/d(beta).
        var tan = Math.abs(th / b);
        var rad = Math.abs(0.5 * (1 + (k === 0 ? 1 : -1) * b / root));
        var mu = tan * rad; // total magnification
        if (k === 1 && mu < 0.03) continue; // faint secondary images are invisible
        var rRad = st.r * Math.max(Math.min(rad, 3), 0.35);
        // Secondary images are demagnified; fade them so they read as faint.
        var a = k === 0 ? alpha : alpha * Math.min(1, mu * 1.6);

        // The source width is exaggerated as lensing gets strong, so a full
        // ring is reachable by hand. Blended in so the image grows smoothly.
        var srcR = 2.5 + st.r * 3;
        var blend = Math.max(0, Math.min(1, (tan - 1) / 2));
        var rs = st.r + (srcR - st.r) * blend;

        if (tan > 3) {
          // Strongly lensed: draw a true arc around the lens. Its angular span
          // is the source width over its distance from the lens, closing into
          // an Einstein ring as the star lines up behind the cursor.
          var span = Math.min(Math.PI * 2, (2 * srcR) / b);
          var dir = k === 0 ? angle : angle + Math.PI;
          ctx.strokeStyle = 'rgba(' + st.c[0] + ',' + st.c[1] + ',' + st.c[2] + ',' + a.toFixed(3) + ')';
          ctx.lineWidth = Math.max(0.6, 2 * rRad);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(lens.x, lens.y, Math.abs(th), dir - span / 2, dir + span / 2);
          ctx.stroke();
        } else {
          drawStar(lens.x + ux * th, lens.y + uy * th, rs * tan, rRad, angle, a, st.c);
        }
      }
    }
  }

  function frame(t) {
    lens.x += (lens.tx - lens.x) * 0.18;
    lens.y += (lens.ty - lens.y) * 0.18;
    lens.s += (lens.ts - lens.s) * 0.06;
    draw(t);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  if (!reduceMotion) requestAnimationFrame(frame);

  // ----------------------------------------------------------------- odometer

  var footer = document.querySelector('footer');
  if (!footer) return;

  var frames = [
    { speed: 29.78, text: function (d) { return 'Since you arrived, the Earth has carried you ' + d + ' around the Sun.'; } },
    { speed: 230,   text: function (d) { return 'Since you arrived, the Sun has carried you ' + d + ' around the center of the Milky Way.'; } },
    { speed: 370,   text: function (d) { return 'Since you arrived, you have moved ' + d + ' relative to the cosmic microwave background.'; } },
    { speed: 0,     text: function () { return 'Since you arrived, you have not moved at all. Relative to yourself, that is.'; } }
  ];
  var current = 0;
  var start = performance.now();

  var note = document.createElement('div');
  note.className = 'cosmos-note';

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'odometer';
  btn.setAttribute('aria-live', 'off');
  btn.title = 'Change reference frame';
  var label = document.createElement('span');
  label.className = 'odometer-text';
  var hint = document.createElement('span');
  hint.className = 'odometer-hint';
  hint.textContent = 'change frame';
  btn.appendChild(label);
  btn.appendChild(hint);
  note.appendChild(btn);

  if (finePointer && !reduceMotion) {
    var lensHint = document.createElement('p');
    lensHint.className = 'lens-hint';
    lensHint.textContent = 'Move your cursor through the stars. Their light bends around a mass you cannot see, the way it bends around dark matter.';
    note.appendChild(lensHint);
  }

  footer.insertBefore(note, footer.querySelector('.made-by'));

  var fmt = new Intl.NumberFormat('en-US');
  function update() {
    var f = frames[current];
    var km = Math.round(f.speed * (performance.now() - start) / 1000);
    label.textContent = f.text('<KM>').replace('<KM>', fmt.format(km) + ' km');
  }

  btn.addEventListener('click', function () {
    current = (current + 1) % frames.length;
    update();
  });

  update();
  setInterval(update, reduceMotion ? 1000 : 100);
})();
