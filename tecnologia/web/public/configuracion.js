// URL de la API, editable sin recompilar la web.
// En la computadora (Docker o ng serve, http://localhost:4200) se usa la API local;
// con el dominio propio (Cloudflare, ADR-010) se usa api.hampiayacucho.app;
// en la URL de Vercel (*.vercel.app) se sigue usando la API de Render (ADR-009).
window.__HAMPI_API__ = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000'
  : location.hostname.endsWith('hampiayacucho.app')
    ? 'https://api.hampiayacucho.app'
    : 'https://hampi-api.onrender.com';
