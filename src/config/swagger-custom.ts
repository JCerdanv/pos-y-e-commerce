// src/config/swagger-custom.ts
// review: Script personalizado inyectado en Swagger UI para auto-autorización JWT y seguimiento de órdenes pendientes por usuario

export const swaggerCustomJsStr = `
  window.addEventListener('load', function() {
    const VAULT_KEY = 'swagger_sessions_vault';

    // review: Lee el almacén de sesiones vigentes indexadas por userId (sub)
    function getSessionsVault() {
      try {
        const vault = JSON.parse(localStorage.getItem(VAULT_KEY) || '{}');
        const nowSec = Math.floor(Date.now() / 1000);
        let changed = false;
        Object.keys(vault).forEach((uid) => {
          if (vault[uid]?.exp && vault[uid].exp <= nowSec) {
            delete vault[uid];
            changed = true;
          }
        });
        if (changed) localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
        return vault;
      } catch (e) {
        return {};
      }
    }

    // review: Guarda o actualiza una sesión vigente en el almacén por userId
    function saveSessionToVault(token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (!payload?.sub) return;
        const vault = getSessionsVault();
        vault[payload.sub] = {
          userId: payload.sub,
          ecorreo: payload.ecorreo || 'Usuario',
          role: payload.role || '',
          exp: payload.exp || null,
          token: token,
        };
        localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
      } catch (e) {}
    }

    // review: Activa una sesión específica en Swagger UI y sincroniza sus órdenes pendientes
    function switchActiveSession(token) {
      localStorage.removeItem('swagger_active_ref');
      if (!token) {
        localStorage.removeItem('authorized');
        if (window.ui) {
          window.ui.authActions.logout(['bearer']);
        }
        return;
      }
      if (window.ui) window.ui.preauthorizeApiKey('bearer', token);
      localStorage.setItem('authorized', JSON.stringify({
        bearer: { name: 'bearer', schema: { type: 'http', scheme: 'bearer' }, value: token }
      }));
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (payload?.sub) {
          syncPendingOrderForUser(token, payload.sub);
        }
      } catch (e) {}
    }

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
        // review: Evita cruce si cambió de usuario durante la consulta
        if (getCurrentUserId() !== userId) return;
        if (pendingOrder) {
          localStorage.setItem('swagger_active_ref', JSON.stringify({
            userId: userId,
            type: 'PENDING_ORDER',
            orderNumber: pendingOrder.orderNumber || '',
            id: pendingOrder.id
          }));
        } else {
          localStorage.removeItem('swagger_active_ref');
        }
      } catch (e) {}
    }

    // review: Intercepta peticiones fetch para capturar JWT al hacer login, Cart ID y Order ID
    const origFetch = window.fetch;

    // review: Sincroniza órdenes pendientes si el usuario recarga la página (F5) con sesión activa
    try {
      const initialAuth = JSON.parse(localStorage.getItem('authorized') || 'null');
      const initialToken = initialAuth?.bearer?.value;
      const initialUserId = getCurrentUserId();
      if (initialToken && initialUserId) {
        saveSessionToVault(initialToken);
        syncPendingOrderForUser(initialToken, initialUserId);
      }
    } catch (e) {}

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
              saveSessionToVault(token);
              switchActiveSession(token);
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

    // review: Fila superior que agrupa el selector rápido de cuentas, la píldora de sesión y el botón Salir
    const topRow = document.createElement('div');
    topRow.style.cssText = 'display:flex;align-items:center;gap:6px;';
    container.appendChild(topRow);

    const quickSelect = document.createElement('select');
    quickSelect.id = 'quick-session-switcher';
    quickSelect.title = 'Cambiar rápidamente entre sesiones activas';
    quickSelect.style.cssText = 'display:none;padding:5px 8px;border-radius:16px;font-size:11px;font-weight:bold;background:#0f172a;color:#f8fafc;border:1px solid #334155;cursor:pointer;outline:none;';
    quickSelect.addEventListener('change', (e) => {
      const selectedUserId = e.target.value;
      if (!selectedUserId) return;
      const vault = getSessionsVault();
      if (vault[selectedUserId]?.token) {
        switchActiveSession(vault[selectedUserId].token);
      }
    });
    topRow.appendChild(quickSelect);

    const badge = document.createElement('div');
    badge.id = 'jwt-session-badge';
    badge.style.cssText = 'padding:6px 14px;border-radius:20px;font-size:12px;font-weight:bold;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;box-shadow:0 2px 8px rgba(0,0,0,0.25);transition:all 0.3s ease;';
    badge.innerText = '🔒 Sin sesión activa';
    topRow.appendChild(badge);

    const logoutBtn = document.createElement('button');
    logoutBtn.innerText = 'Salir';
    logoutBtn.title = 'Cerrar sesión actual (mantiene sesiones guardadas en el selector)';
    logoutBtn.style.cssText = 'display:none;padding:5px 10px;border-radius:16px;font-size:11px;font-weight:bold;background:#dc2626;color:#ffffff;border:1px solid #991b1b;cursor:pointer;';
    logoutBtn.addEventListener('click', () => switchActiveSession(null));
    topRow.appendChild(logoutBtn);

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

        // review: Filtra visualmente tanto secciones completas como endpoints individuales según el rol del JWT activo
    function filterSwaggerByRole(role) {
      const sections = document.querySelectorAll('.opblock-tag-section');

      sections.forEach((section) => {
        const tagText = (section.querySelector('.opblock-tag')?.textContent || '').toLowerCase();

        // 1. Si es ADMIN, mostrar absolutamente todas las secciones y endpoints
        if (role === 'ADMIN') {
          section.style.display = '';
          section.querySelectorAll('.opblock').forEach((op) => {
            op.style.display = '';
          });
          return;
        }

        // 2. Filtro a nivel de sección completa según rol
        if (role === 'CASHIER') {
          if (tagText.includes('dashboard')) {
            section.style.display = 'none';
            return;
          }
        } else if (role === 'CUSTOMER') {
          if (tagText.includes('dashboard') || tagText.includes('pos')) {
            section.style.display = 'none';
            return;
          }
        } else {
          // Sin sesión activa: solo permitir secciones públicas
          const publicTags = ['autenticación', 'auth', 'catálogo', 'catalog', 'usuarios', 'users', 'app'];
          if (!publicTags.some((p) => tagText.includes(p))) {
            section.style.display = 'none';
            return;
          }
        }

// src/config/swagger-custom.ts
        // 3. Filtro fino a nivel de endpoint individual (.opblock)
        let visibleOpsCount = 0;
        const opblocks = section.querySelectorAll('.opblock');

        opblocks.forEach((op) => {
          const method = (op.querySelector('.opblock-summary-method')?.textContent || '').trim().toUpperCase();
          const path = (op.querySelector('.opblock-summary-path')?.textContent || '').trim().toLowerCase();
          const desc = (op.querySelector('.opblock-summary-description')?.textContent || '').trim().toLowerCase();

          let hideOp = false;

          // Regla general: ocultar endpoints marcados como Solo ADMIN o destructivos
          if (desc.includes('solo admin') || desc.includes('hard delete')) {
            hideOp = true;
          }

          // Catálogo: solo ADMIN puede crear, editar, eliminar o ver inventario con costos
          if (path.includes('/catalog/')) {
            if (method !== 'GET' || path.includes('/inventory')) {
              hideOp = true;
            }
          }

          // Usuarios: solo ADMIN lista todos, crea staff o elimina cuentas
          if (path.includes('/users')) {
            const isRegister = path.includes('/register');
            const isSelfRoute = Boolean(role) && (path.includes('/addresses') || path.endsWith('/me'));
            if (!isRegister && !isSelfRoute) {
              hideOp = true;
            }
          }

          // Órdenes y Pagos: para CUSTOMER solo mostrar su historial (/my-orders) y cancelación propia
          if (role !== 'CASHIER') {
            if (
              path.endsWith('/orders') ||
              path.includes('/orders/social-media') ||
              (path.includes('/orders/') && path.includes('/status'))
            ) {
              hideOp = true;
            }
            if (path.includes('/payments/webhook')) {
              hideOp = true;
            }
          }

          // Sin sesión activa: ocultar rutas que requieren token (candado cerrado o /auth/profile)
          if (!role) {
            const isLocked = op.querySelector('.authorization__btn.locked');
            if (isLocked || path.includes('/auth/profile')) {
              hideOp = true;
            }
          }

          op.style.display = hideOp ? 'none' : '';
          if (!hideOp) visibleOpsCount++;
        });

        // Si la sección quedó sin endpoints visibles, ocultar también su cabecera
        section.style.display = visibleOpsCount > 0 ? '' : 'none';
      });
    }

    let isExpiring = false;
    let lastVaultSignature = '';

    setInterval(() => {
      try {
        const currentUserId = getCurrentUserId();
        const vault = getSessionsVault();
        const vaultUsers = Object.values(vault);

        // review: Actualiza opciones del selector rápido si hay sesiones vigentes guardadas
        const newSignature = vaultUsers.map((u) => u.userId).join(',') + '|' + (currentUserId || '');
        if (newSignature !== lastVaultSignature) {
          lastVaultSignature = newSignature;
          if (vaultUsers.length > 0) {
            quickSelect.style.display = 'block';
            quickSelect.innerHTML = '';
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.text = '🔄 Cambiar cuenta...';
            quickSelect.appendChild(placeholder);
            vaultUsers.forEach((u) => {
              const opt = document.createElement('option');
              opt.value = u.userId;
              opt.text = u.ecorreo + ' (' + u.role + ')';
              if (u.userId === currentUserId) opt.selected = true;
              quickSelect.appendChild(opt);
            });
          } else {
            quickSelect.style.display = 'none';
          }
        }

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
                switchActiveSession(null);
                filterSwaggerByRole(null);
                badge.style.background = '#b91c1c';
                badge.style.color = '#ffffff';
                badge.style.border = '1px solid #991b1b';
                badge.innerText = '⛔ Sesión expirada - Cerrando...';
                setTimeout(() => window.location.reload(), 1200);
              }, 2000);
              return;
            }

            logoutBtn.style.display = 'block';

            // review: Aplica el filtro de visibilidad en Swagger según el rol del JWT
            filterSwaggerByRole(payload.role || null);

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

        // 4. Sin sesión activa: ocultar secciones privadas (fondo blanco y texto negro)
        logoutBtn.style.display = 'none';
        filterSwaggerByRole(null);

        badge.style.background = '#ffffff';
        badge.style.color = '#0f172a';
        badge.style.border = '1px solid #cbd5e1';
        badge.innerText = '🔒 Sin sesión activa';
      } catch (e) {}
    }, 1000);
  });
`;
