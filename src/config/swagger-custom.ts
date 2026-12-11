// src/config/swagger-custom.ts
// review: Script personalizado inyectado en Swagger UI para auto-autorización JWT y seguimiento de órdenes pendientes por usuario

export const swaggerCustomJsStr = `
  window.addEventListener('load', function() {

    // review: Obtiene el userId (sub) del token JWT activo almacenado en localStorage
    function getCurrentUserId() {
      try {
        const authData = JSON.parse(localStorage.getItem('authorized') || 'null');
        const token = authData?.bearer?.value;
        if (!token) return null;
        const payload = JSON.parse(atob(token.split('.')[1]));
        return payload?.sub || null;
      } catch (e) {
        return null;
      }
    }

    // review: Consulta en segundo plano si el usuario autenticado tiene órdenes PENDING para mostrar alerta
    async function syncPendingOrderForUser(token, userId) {
      try {
        const res = await origFetch('/api/orders/my-orders', {
          headers: { Authorization: 'Bearer ' + token }
        });
        if (!res.ok) return;
        const json = await res.json();
        const orders = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        const pendingOrder = orders.find((o) => o.status === 'PENDING');
        if (pendingOrder) {
          localStorage.setItem('swagger_active_ref', JSON.stringify({
            userId: userId,
            type: 'PENDING_ORDER',
            orderNumber: pendingOrder.orderNumber || '',
            id: pendingOrder.id
          }));
        } else {
          const current = JSON.parse(localStorage.getItem('swagger_active_ref') || 'null');
          if (current && current.userId !== userId) {
            localStorage.removeItem('swagger_active_ref');
          }
        }
      } catch (e) {}
    }

    // review: Intercepta peticiones fetch para capturar JWT al hacer login, Cart ID y Order ID
    const origFetch = window.fetch;
    window.fetch = async function(...args) {
      const response = await origFetch.apply(this, args);
      try {
        const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        if (response.status === 200 || response.status === 201) {
          const clone = response.clone();
          const json = await clone.json();
          const data = json?.data || json;

          if (url.includes('/auth/login')) {
            const token = data?.access_token;
            if (token) {
              if (window.ui) window.ui.preauthorizeApiKey('bearer', token);
              localStorage.setItem('authorized', JSON.stringify({
                bearer: { name: 'bearer', schema: { type: 'http', scheme: 'bearer' }, value: token }
              }));
              const payload = JSON.parse(atob(token.split('.')[1]));
              if (payload?.sub) {
                localStorage.removeItem('swagger_active_ref');
                syncPendingOrderForUser(token, payload.sub);
              }
            }
          }

          const activeUserId = getCurrentUserId();

          if (activeUserId && url.includes('/ecommerce/cart') && data?.cartId) {
            localStorage.setItem('swagger_active_ref', JSON.stringify({
              userId: activeUserId,
              type: 'CART',
              id: data.cartId
            }));
          }

          if (activeUserId && url.includes('/ecommerce/checkout') && data?.id) {
            localStorage.setItem('swagger_active_ref', JSON.stringify({
              userId: activeUserId,
              type: 'PENDING_ORDER',
              orderNumber: data.orderNumber || '',
              id: data.id
            }));
          }

          // review: Oculta la píldora pendiente si el usuario cancela la orden
          if (activeUserId && url.includes('/orders/') && url.includes('/cancel')) {
            localStorage.removeItem('swagger_active_ref');
          }
        }
      } catch (e) {}
      return response;
    };

    // review: Contenedor flotante superior derecho que apila la píldora de sesión y la de referencia activa
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;top:12px;right:20px;z-index:9999;display:flex;flex-direction:column;align-items:flex-end;gap:6px;font-family:sans-serif;';
    document.body.appendChild(container);

    const badge = document.createElement('div');
    badge.id = 'jwt-session-badge';
    badge.style.cssText = 'padding:6px 14px;border-radius:20px;font-size:12px;font-weight:bold;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;box-shadow:0 2px 8px rgba(0,0,0,0.25);transition:all 0.3s ease;';
    badge.innerText = '🔒 Sin sesión activa';
    container.appendChild(badge);

    const refBadge = document.createElement('div');
    refBadge.id = 'active-ref-badge';
    refBadge.style.cssText = 'display:none;padding:5px 12px;border-radius:20px;font-size:11px;font-weight:bold;background:#1e293b;color:#f8fafc;border:1px solid #475569;box-shadow:0 2px 8px rgba(0,0,0,0.25);cursor:pointer;user-select:all;transition:all 0.2s ease;';
    refBadge.title = 'Haz clic para copiar el UUID';
    container.appendChild(refBadge);

    let copiedFeedback = false;
    refBadge.addEventListener('click', () => {
      try {
        const ref = JSON.parse(localStorage.getItem('swagger_active_ref') || 'null');
        if (ref?.id && ref.userId === getCurrentUserId()) {
          navigator.clipboard.writeText(ref.id);
          copiedFeedback = true;
          refBadge.style.background = '#0284c7';
          refBadge.innerText = '✅ ¡UUID copiado al portapapeles!';
          setTimeout(() => { copiedFeedback = false; }, 1500);
        }
      } catch (e) {}
    });

    let isExpiring = false;

    setInterval(() => {
      try {
        const currentUserId = getCurrentUserId();

        if (!copiedFeedback) {
          const ref = JSON.parse(localStorage.getItem('swagger_active_ref') || 'null');
          if (currentUserId && ref?.id && ref.userId === currentUserId) {
            refBadge.style.display = 'block';
            if (ref.type === 'PENDING_ORDER') {
              refBadge.style.background = '#b45309';
              refBadge.style.border = '1px solid #92400e';
              const label = ref.orderNumber ? ref.orderNumber + ' • ' : '';
              refBadge.innerText = '⏳ Pago pendiente: ' + label + ref.id + ' 📋';
            } else {
              refBadge.style.background = '#334155';
              refBadge.style.border = '1px solid #475569';
              refBadge.innerText = '🛒 Carrito activo: ' + ref.id + ' 📋';
            }
          } else {
            refBadge.style.display = 'none';
          }
        }

        if (isExpiring) return;

        const authData = localStorage.getItem('authorized');
        if (authData) {
          const parsed = JSON.parse(authData);
          const token = parsed?.bearer?.value;
          if (token) {
            const payload = JSON.parse(atob(token.split('.')[1]));
            const nowSec = Math.floor(Date.now() / 1000);
            const remaining = payload.exp ? payload.exp - nowSec : null;

            // 1. Si el tiempo se agotó: esperar 2 segundos antes de mostrar el aviso y recargar
            if (remaining !== null && remaining <= 0) {
              isExpiring = true;
              setTimeout(() => {
                localStorage.removeItem('authorized');
                localStorage.removeItem('swagger_active_ref');
                badge.style.background = '#b91c1c';
                badge.style.color = '#ffffff';
                badge.style.border = '1px solid #991b1b';
                badge.innerText = '⛔ Sesión expirada - Cerrando...';
                setTimeout(() => window.location.reload(), 1200);
              }, 2000);
              return;
            }

            const loginDate = payload.iat
              ? new Date(payload.iat * 1000).toLocaleString('es-PE', {
                  day: '2-digit', month: '2-digit', year: 'numeric',
                  hour: '2-digit', minute: '2-digit', second: '2-digit',
                })
              : '';

            // 2. Últimos 3 minutos (180 segundos): alerta ámbar con cuenta regresiva
            if (remaining !== null && remaining <= 180) {
              const mins = String(Math.floor(remaining / 60)).padStart(2, '0');
              const secs = String(remaining % 60).padStart(2, '0');
              badge.style.background = '#d97706';
              badge.style.color = '#ffffff';
              badge.style.border = '1px solid #b45309';
              badge.innerText = '⏳ ' + (payload.ecorreo || 'Sesión') + ' (' + (payload.role || '') + ') • Expira en ' + mins + ':' + secs;
              return;
            }

            // 3. Sesión vigente normal (verde)
            badge.style.background = '#15803d';
            badge.style.color = '#ffffff';
            badge.style.border = '1px solid #166534';
            badge.innerText = '🟢 ' + (payload.ecorreo || 'Autenticado') + ' (' + (payload.role || '') + ')' + (loginDate ? ' • ' + loginDate : '');
            return;
          }
        }

        // 4. Sin sesión activa (fondo blanco y texto negro)
        badge.style.background = '#ffffff';
        badge.style.color = '#0f172a';
        badge.style.border = '1px solid #cbd5e1';
        badge.innerText = '🔒 Sin sesión activa';
      } catch (e) {}
    }, 1000);
  });
`;
