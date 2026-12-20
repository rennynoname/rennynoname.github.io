// cosmos.js: a lensable starfield and a "where are you" odometer.
//
// 1. Starfield. The stars behind the page are the real sky overhead for the
//    visitor right now: catalog stars (sky-data.json) placed by the visitor's
//    local sidereal time and latitude, looking straight up (zenith at the
//    centre of the screen, north at the top, east on the left, as a sky map
//    held overhead). Location comes from the browser's time zone, with no
//    permission prompt; visitors can opt in to their exact location. The sky
//    turns in real time. If the catalog can't load, random stars stand in.
//
//    The cursor (or a finger) is an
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
  var stars = [];       // what gets drawn: {x, y, r, a, c, tw, ph}
  var catalog = null;   // [[ra deg, dec deg, magnitude, B-V], ...]
  var fade = 0;         // stars fade in once placed

  // ---- where the visitor is

  var DEG = Math.PI / 180;
  var place = { lat: 51.48, lon: 0, label: 'Greenwich', exact: false };

  function placeFromTimeZone(zones) {
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var c = zones && zones[tz];
    if (!c) return;
    var city = tz.split('/').pop().replace(/_/g, ' ');
    place = { lat: c[0], lon: c[1], label: city, exact: false };
  }

  // ---- star colour from B-V index, softened to sit in the site's palette

  function starColour(bv) {
    var stops = [[-0.3, [196, 212, 246]], [0.0, [214, 224, 244]], [0.6, [238, 233, 226]],
                 [1.1, [244, 222, 196]], [1.8, [242, 198, 164]]];
    if (bv <= stops[0][0]) return stops[0][1];
    for (var i = 1; i < stops.length; i++) {
      if (bv <= stops[i][0]) {
        var t = (bv - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
        var a = stops[i - 1][1], b = stops[i][1];
        return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t),
                Math.round(a[2] + (b[2] - a[2]) * t)];
      }
    }
    return stops[stops.length - 1][1];
  }

  // ---- place catalog stars in the visitor's sky right now

  function placeStars() {
    if (!catalog) return;
    var jd = Date.now() / 86400000 + 2440587.5;
    var gmst = 280.46061837 + 360.98564736629 * (jd - 2451545);
    var lst = gmst + place.lon;
    var sinLat = Math.sin(place.lat * DEG), cosLat = Math.cos(place.lat * DEG);

    // Stereographic projection centred on the zenith. The screen's corners
    // reach about 70 degrees from the zenith, so most of the sky above the
    // horizon is in view and the constellations keep their familiar shapes.
    var cx = W / 2, cy = H / 2;
    var scale = Math.sqrt(W * W + H * H) / 2 / (2 * Math.tan(35 * DEG));
    var margin = 140; // keep stars just off screen so lensing can pull them in

    var out = [];
    for (var i = 0; i < catalog.length; i++) {
      var s = catalog[i];
      var ha = (lst - s[0]) * DEG, dec = s[1] * DEG;
      var sinDec = Math.sin(dec), cosDec = Math.cos(dec);
      var sinAlt = sinLat * sinDec + cosLat * cosDec * Math.cos(ha);
      if (sinAlt < 0) continue; // below the horizon
      var alt = Math.asin(sinAlt);
      // Azimuth from north through east.
      var az = Math.atan2(-cosDec * Math.sin(ha), sinDec * cosLat - cosDec * Math.cos(ha) * sinLat);
      var rr = scale * 2 * Math.tan((Math.PI / 2 - alt) / 2);
      var x = cx - rr * Math.sin(az); // east on the left, as seen looking up
      var y = cy - rr * Math.cos(az); // north at the top
      if (x < -margin || x > W + margin || y < -margin || y > H + margin) continue;

      var m = s[2];
      var horizon = Math.min(1, alt / (12 * DEG)); // dimmer near the horizon
      out.push({
        x: x, y: y,
        r: Math.max(0.38, 1.8 - 0.25 * m),
        a: Math.max(0.14, Math.min(0.85, 0.9 - 0.12 * m)) * (0.35 + 0.65 * horizon),
        c: s[4] || (s[4] = starColour(s[3])),
        tw: 0.4 + ((i * 7919) % 100) / 70,  // steady per-star twinkle
        ph: (i * 2.399) % (Math.PI * 2)
      });
    }
    stars = out;
  }

  // ---- fallback: random stars if the catalog can't load

  function randomStars() {
    var palette = [[236, 231, 225], [236, 231, 225], [236, 231, 225], [214, 222, 240], [240, 214, 186]];
    var count = Math.min(420, Math.round((W * H) / 3800));
    stars = [];
    for (var i = 0; i < count; i++) {
      var big = Math.random() < 0.06;
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: big ? 1.1 + Math.random() * 0.6 : 0.35 + Math.random() * 0.7,
        a: big ? 0.55 + Math.random() * 0.3 : 0.18 + Math.random() * 0.4,
        c: palette[(Math.random() * palette.length) | 0],
        tw: 0.4 + Math.random() * 1.4, ph: Math.random() * Math.PI * 2
      });
    }
  }

  var usingCatalog = false;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (usingCatalog) placeStars();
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
    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      var x = st.x, y = st.y; // fixed to the sky, so no scroll parallax
      var tw = reduceMotion ? 1 : 0.8 + 0.2 * Math.sin(t * 0.001 * st.tw + st.ph);
      var alpha = st.a * tw * fade;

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
    if (stars.length && fade < 1) fade = Math.min(1, fade + 0.02);
    draw(t);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  if (!reduceMotion) requestAnimationFrame(frame);

  // Load the catalog, then keep the sky turning: the Earth rotates a quarter
  // of a degree a minute, so re-placing the stars every few seconds is smooth.
  var onPlaceChange = function () {};
  fetch('sky-data.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      catalog = data.stars;
      placeFromTimeZone(data.zones);
      usingCatalog = true;
      placeStars();
      if (reduceMotion) { fade = 1; draw(0); }
      setInterval(function () { placeStars(); if (reduceMotion) draw(0); }, reduceMotion ? 60000 : 4000);
      onPlaceChange();
    })
    .catch(function () {
      randomStars();
      if (reduceMotion) { fade = 1; draw(0); }
    });

  function useExactLocation(done) {
    if (!navigator.geolocation) return done(false);
    navigator.geolocation.getCurrentPosition(function (pos) {
      // Used only here in the browser, to place the stars; never sent anywhere.
      place = { lat: pos.coords.latitude, lon: pos.coords.longitude, label: null, exact: true };
      placeStars();
      if (reduceMotion) draw(0);
      done(true);
    }, function () { done(false); }, { maximumAge: 600000, timeout: 15000 });
  }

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

  // Caption: whose sky this is, an opt-in for exact location, and the lens hint.
  var skyHint = document.createElement('p');
  skyHint.className = 'lens-hint';
  var skyText = document.createElement('span');
  var locBtn = document.createElement('button');
  locBtn.type = 'button';
  locBtn.className = 'odometer-hint sky-locate';
  locBtn.textContent = 'use my exact location';
  var lensText = document.createElement('span');
  var canLens = finePointer && !reduceMotion;

  function updateSkyText() {
    if (!usingCatalog) {
      skyText.textContent = '';
      locBtn.hidden = true;
      lensText.textContent = canLens
        ? 'Move your cursor through the stars. Their light bends around a mass you cannot see, the way it bends around dark matter.'
        : '';
      return;
    }
    lensText.textContent = canLens
      ? ' Move your cursor through them: their light bends around a mass you cannot see, the way it bends around dark matter.'
      : '';
    skyText.textContent = place.exact
      ? 'These are the stars overhead right now, where you are.'
      : 'These are the stars overhead right now, as seen from near ' + place.label + '.';
    locBtn.hidden = place.exact || !navigator.geolocation;
  }

  locBtn.addEventListener('click', function () {
    locBtn.textContent = 'finding you\u2026';
    useExactLocation(function (ok) {
      locBtn.textContent = ok ? 'use my exact location' : 'location unavailable';
      updateSkyText();
    });
  });

  skyHint.appendChild(skyText);
  skyHint.appendChild(lensText);
  skyHint.appendChild(locBtn);
  note.appendChild(skyHint);
  onPlaceChange = updateSkyText;
  updateSkyText();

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
