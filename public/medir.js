// Medidor de visitas dos sites entregues. Sem cookies, sem IP e sem dados pessoais:
// só soma uma visita por sessão e um contato iniciado (WhatsApp, telefone, e-mail ou formulário).
(function () {
  var script = document.currentScript
  if (!script) return
  var d = script.dataset
  if (!d.site || !d.api || !d.key) return

  function once(kind) {
    var name = 'medir-' + kind
    try {
      if (sessionStorage.getItem(name)) return
      sessionStorage.setItem(name, '1')
    } catch { /* navegação privada: conta mesmo assim */ }
    fetch(d.api + '/rest/v1/rpc/track_event', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: d.key },
      body: JSON.stringify({ p_key: d.site, p_kind: kind }),
    }).catch(function () {})
  }

  once('visit')
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]')
    if (a && /^(tel:|mailto:|whatsapp:)|^https?:\/\/(wa\.me|(api|web)\.whatsapp\.com)\//i.test(a.href)) once('contact')
  }, true)
  document.addEventListener('submit', function () { once('contact') }, true)
})()
