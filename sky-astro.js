// sky-astro.js: where the Sun, Moon and naked-eye planets are, for cosmos.js.
//
// Planets: Keplerian orbits from E. M. Standish's approximate elements (JPL,
// valid 1800-2050), accurate to a few arcminutes. Moon: the main periodic
// terms of the lunar theory (after Meeus), accurate to about a tenth of a
// degree before parallax. All results are right ascension and declination in
// degrees, referred to J2000 like the star catalog.

(function (root) {
  'use strict';

  var DEG = Math.PI / 180;
  var OBLIQUITY = 23.43928 * DEG;

  // name: [a, e, I, L, long. perihelion, long. node] and rates per century
  var ELEMENTS = {
    Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
              [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
    Venus:   [[0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
              [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
    Earth:   [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
              [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0]],
    Mars:    [[1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
              [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
    Jupiter: [[5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
              [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
    Saturn:  [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
              [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]]
  };

  // Absolute magnitudes, for a rough brightness (phase effects ignored).
  var ABS_MAG = { Mercury: -0.4, Venus: -4.4, Mars: -1.52, Jupiter: -9.4, Saturn: -8.9 };

  function heliocentric(name, T) {
    var el = ELEMENTS[name], b = el[0], r = el[1];
    var a = b[0] + r[0] * T, e = b[1] + r[1] * T, I = (b[2] + r[2] * T) * DEG;
    var L = b[3] + r[3] * T, peri = b[4] + r[4] * T, node = (b[5] + r[5] * T) * DEG;
    var w = peri * DEG - node;
    var M = ((L - peri) % 360 + 540) % 360 - 180; // mean anomaly, -180..180
    M *= DEG;
    var E = M + e * Math.sin(M);
    for (var i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    var xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    var cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(node), sn = Math.sin(node);
    var ci = Math.cos(I), si = Math.sin(I);
    return [
      (cw * cn - sw * sn * ci) * xp + (-sw * cn - cw * sn * ci) * yp,
      (cw * sn + sw * cn * ci) * xp + (-sw * sn + cw * cn * ci) * yp,
      (sw * si) * xp + (cw * si) * yp
    ];
  }

  function eclipticToRaDec(x, y, z) {
    var ye = y * Math.cos(OBLIQUITY) - z * Math.sin(OBLIQUITY);
    var ze = y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY);
    var ra = Math.atan2(ye, x) / DEG;
    return { ra: (ra + 360) % 360, dec: Math.atan2(ze, Math.sqrt(x * x + ye * ye)) / DEG };
  }

  function moon(jd) {
    var d = jd - 2451545, T = d / 36525;
    var Lp = 218.316 + 13.176396 * d;  // mean longitude
    var Mp = (134.963 + 13.064993 * d) * DEG; // Moon's mean anomaly
    var Ms = (357.529 + 0.98560028 * d) * DEG; // Sun's mean anomaly
    var D = (297.850 + 12.190749 * d) * DEG;  // mean elongation
    var F = (93.272 + 13.229350 * d) * DEG;   // argument of latitude
    var lon = Lp + 6.289 * Math.sin(Mp) + 1.274 * Math.sin(2 * D - Mp) + 0.658 * Math.sin(2 * D)
      + 0.214 * Math.sin(2 * Mp) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F)
      + 0.059 * Math.sin(2 * D - 2 * Mp) + 0.057 * Math.sin(2 * D - Ms - Mp)
      + 0.053 * Math.sin(2 * D + Mp) + 0.046 * Math.sin(2 * D - Ms)
      - 0.041 * Math.sin(Ms - Mp) - 0.035 * Math.sin(D) - 0.031 * Math.sin(Ms + Mp);
    var lat = 5.128 * Math.sin(F) + 0.281 * Math.sin(Mp + F) + 0.278 * Math.sin(Mp - F)
      + 0.173 * Math.sin(2 * D - F) + 0.055 * Math.sin(2 * D - Mp + F)
      - 0.046 * Math.sin(2 * D - Mp - F) + 0.033 * Math.sin(2 * D + F);
    lon -= 1.3970 * T; // precess from the equinox of date back to J2000
    var l = lon * DEG, b = lat * DEG;
    return eclipticToRaDec(Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b));
  }

  // Everything at Julian date jd: sun, moon (with phase), planets.
  function bodies(jd) {
    var T = (jd - 2451545) / 36525;
    var earth = heliocentric('Earth', T);
    var sun = eclipticToRaDec(-earth[0], -earth[1], -earth[2]);
    var planets = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'].map(function (name) {
      var p = heliocentric(name, T);
      var g = [p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]];
      var rs = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
      var rg = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]);
      var pos = eclipticToRaDec(g[0], g[1], g[2]);
      pos.name = name;
      pos.mag = ABS_MAG[name] + 5 * Math.log10(rs * rg);
      return pos;
    });
    var m = moon(jd);
    // Elongation from the Sun gives the phase.
    var s1 = Math.sin(sun.dec * DEG), c1 = Math.cos(sun.dec * DEG);
    var s2 = Math.sin(m.dec * DEG), c2 = Math.cos(m.dec * DEG);
    var elong = Math.acos(Math.max(-1, Math.min(1, s1 * s2 + c1 * c2 * Math.cos((sun.ra - m.ra) * DEG))));
    m.phaseAngle = Math.PI - elong;             // 0 = full, pi = new
    m.illuminated = (1 + Math.cos(m.phaseAngle)) / 2;
    return { sun: sun, moon: m, planets: planets };
  }

  root.SkyAstro = { bodies: bodies };
})(typeof window !== 'undefined' ? window : globalThis);
