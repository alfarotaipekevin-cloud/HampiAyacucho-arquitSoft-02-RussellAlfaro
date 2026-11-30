// URL de la API, editable sin recompilar la web.
// En la computadora (Docker o ng serve, http://localhost:4200) se usa la API local;
// en la nube (Vercel) se usa la API de Render (ADR-009).
window.__HAMPI_API__ = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000'
  : 'https://hampi-api.onrender.com';
