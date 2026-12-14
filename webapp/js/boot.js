// Startüberwachung (6.14): klassisches Skript, läuft vor den Modulen. Ist die App nach
// einigen Sekunden nicht gestartet, zeigt sie den Schritt, bei dem sie steht, und die
// bis dahin aufgetretenen Fehler. Hilft dort, wo keine Entwicklerwerkzeuge greifbar sind (iPhone).
(function () {
  var errors = [];
  window.enamsStep = 'App-Dateien laden';
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && (t.src || t.href)) errors.push('Datei nicht geladen: ' + String(t.src || t.href).split('/').slice(-2).join('/'));
    else errors.push((e.message || 'Fehler') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    errors.push(String((r && (r.message || r.name)) || r));
  });
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function show() {
    if (window.enamsReady) return;
    var main = document.getElementById('main');
    if (!main || main.querySelector('.fehlerkasten')) return;
    main.innerHTML = '<div class="fehlerkasten" id="start-haengt"><p><b>Die App startet nicht.</b></p>'
      + '<p>Steht bei: ' + esc(window.enamsStep) + '</p>'
      + (errors.length ? '<p>Fehler:</p><ul>' + errors.slice(0, 5).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p>Keine Fehlermeldung.</p>')
      + '<p>Bitte die App ganz schließen (auf dem iPhone im App-Umschalter nach oben wischen) und neu öffnen. '
      + 'Ist sie noch in einem anderen Fenster oder Tab offen, dort schließen.</p>'
      + '<p><button type="button" class="btn" id="start-neu">Neu laden</button></p></div>';
    var b = document.getElementById('start-neu');
    if (b) b.addEventListener('click', function () { location.reload(); });
  }
  setTimeout(show, 8000);
})();
