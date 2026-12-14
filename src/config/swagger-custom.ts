// src/config/swagger-custom.ts
// review: Script personalizado inyectado en Swagger UI para auto-autorización JWT, seguimiento de órdenes pendientes y sugerencia automática de dirección/checkout por usuario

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

    // review: Caché en memoria de la dirección principal (incluyendo su id) por userId
    const userAddressCache = {};

    // review: Obtiene el token Bearer activo almacenado en localStorage
    function getCurrentToken() {
      try {
        const authData = JSON.parse(localStorage.getItem('authorized') || 'null');
        return authData?.bearer?.value || null;
      } catch (e) {
        return null;
      }
    }

    // review: Consulta la dirección registrada del usuario autenticado (isDefault o la primera disponible)
    async function getPreferredAddressForUser(token, userId) {
      if (!token || !userId) return null;
      if (Object.prototype.hasOwnProperty.call(userAddressCache, userId)) {
        return userAddressCache[userId];
      }

      try {
        const res = await origFetch('/api/users/me/addresses', {
          headers: { Authorization: 'Bearer ' + token }
        });
        if (!res.ok) return null;
        const json = await res.json();
        const addresses = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        // review: Evita cruce si cambió de usuario mientras se consultaban sus direcciones
        if (getCurrentUserId() !== userId) return null;

        if (addresses.length > 0) {
          const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
          userAddressCache[userId] = {
            id: defaultAddr.id,
            addressLine: defaultAddr.addressLine,
            district: defaultAddr.district,
            reference: defaultAddr.reference || '',
            isDefault: defaultAddr.isDefault ?? true,
          };
        } else {
          userAddressCache[userId] = null;
        }
        return userAddressCache[userId];
      } catch (e) {
        return null;
      }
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
          getPreferredAddressForUser(token, payload.sub);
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
    // review: Sincroniza órdenes pendientes y dirección si el usuario recarga la página (F5) con sesión activa
    const origFetch = window.fetch;
    try {
      const initialToken = getCurrentToken();
      const initialUserId = getCurrentUserId();
      if (initialToken && initialUserId) {
        saveSessionToVault(initialToken);
        syncPendingOrderForUser(initialToken, initialUserId);
        getPreferredAddressForUser(initialToken, initialUserId);
      }
    } catch (e) {}

    window.fetch = async function(...args) {
      const response = await origFetch.apply(this, args);
      try {
        const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        const method = (args[1]?.method || 'GET').toUpperCase();
        if (response.status === 200 || response.status === 201) {
          const clone = response.clone();
          const json = await clone.json();
          const data = json?.data || json;
          const activeUserId = getCurrentUserId();

          // review: Clasifica la URL interceptada en una acción simple para evaluarla con switch
          let actionType = '';
          if (url.includes('/auth/login')) actionType = 'LOGIN';
          else if (url.includes('/ecommerce/cart')) actionType = 'CART';
          else if (url.includes('/ecommerce/checkout')) actionType = 'CHECKOUT';
          else if (url.includes('/orders/') && url.includes('/cancel')) actionType = 'CANCEL_ORDER';
          else if (url.includes('/users/me/addresses') && method === 'POST') actionType = 'NEW_ADDRESS';

          switch (actionType) {
            case 'LOGIN':
              if (data?.access_token) {
                saveSessionToVault(data.access_token);
                switchActiveSession(data.access_token);
              }
              break;

            case 'CART':
              if (activeUserId && data?.cartId) {
                localStorage.setItem('swagger_active_ref', JSON.stringify({
                  userId: activeUserId,
                  type: 'CART',
                  id: data.cartId
                }));
              }
              break;

            case 'CHECKOUT':
              if (activeUserId && data?.id) {
                localStorage.setItem('swagger_active_ref', JSON.stringify({
                  userId: activeUserId,
                  type: 'PENDING_ORDER',
                  orderNumber: data.orderNumber || '',
                  id: data.id
                }));
              }
              break;

            // review: Oculta la píldora pendiente si el usuario cancela la orden
            case 'CANCEL_ORDER':
              if (activeUserId) {
                localStorage.removeItem('swagger_active_ref');
              }
              break;

            // review: Invalida caché de direcciones si el usuario registró una nueva dirección
            case 'NEW_ADDRESS':
              if (activeUserId) {
                delete userAddressCache[activeUserId];
              }
              break;
          }
        }
      } catch (e) {}
      return response;
    };

    // review: Helper para escribir en el textarea de Swagger UI disparando el evento input de React
    function setSwaggerTextareaValue(textarea, objValue) {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        'value'
      )?.set;
      if (nativeSetter) {
        nativeSetter.call(textarea, JSON.stringify(objValue, null, 2));
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    // review: Observa cuando se abre "Try it out" en direcciones o checkout para sugerir datos reales del usuario
    const addressAutofillObserver = new MutationObserver(async () => {
      try {
        const userId = getCurrentUserId();
        const token = getCurrentToken();
        if (!userId || !token) return;

        // 1. Autocompletado en POST /api/users/me/addresses
        const addrBlock = document.querySelector(
          '[id*="post_api_users_me_addresses"], [id*="UsersController_addAddress"]'
        );
        if (addrBlock) {
          const textarea = addrBlock.querySelector('textarea.body-param__text');
          if (textarea && textarea.dataset.autofilledUser !== userId) {
            textarea.dataset.autofilledUser = userId;
            const userAddress = await getPreferredAddressForUser(token, userId);
            if (userAddress && getCurrentUserId() === userId) {
              const { id, ...addressPayload } = userAddress;
              setSwaggerTextareaValue(textarea, addressPayload);
            }
          }
        }

        // 2. Autocompletado de addressId en POST /api/ecommerce/checkout
        const checkoutBlock = document.querySelector(
          '[id*="post_api_ecommerce_checkout"], [id*="EcommerceController_checkout"]'
        );
        if (checkoutBlock) {
          const textarea = checkoutBlock.querySelector('textarea.body-param__text');
          if (textarea && textarea.dataset.autofilledUser !== userId) {
            textarea.dataset.autofilledUser = userId;
            const userAddress = await getPreferredAddressForUser(token, userId);
            if (userAddress?.id && getCurrentUserId() === userId) {
              let currentPayload = {};
              try {
                currentPayload = JSON.parse(textarea.value || '{}');
              } catch (e) {}
              // review: Conserva otros campos del ejemplo del DTO (ej. notes o paymentMethod) y reemplaza addressId
              const updatedPayload = {
                ...currentPayload,
                addressId: userAddress.id,
              };
              setSwaggerTextareaValue(textarea, updatedPayload);
            }
          }
        }
      } catch (e) {}
    });

    addressAutofillObserver.observe(document.body, { childList: true, subtree: true });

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

    // review: Filtra endpoints leyendo las etiquetas de rol explícitas en @ApiOperation ([ADMIN], [ADMIN, CASHIER], [PÚBLICO])
    function filterSwaggerByRole(role) {
      const sections = document.querySelectorAll('.opblock-tag-section');

      sections.forEach((section) => {
        if (role === 'ADMIN') {
          section.style.display = '';
          section.querySelectorAll('.opblock').forEach((op) => {
            op.style.display = '';
          });
          return;
        }

        const opblocks = section.querySelectorAll('.opblock');
        let visibleOpsCount = 0;

        opblocks.forEach((op) => {
          const rawDesc = (op.querySelector('.opblock-summary-description')?.textContent || '').trim().toUpperCase();
          const isLocked = Boolean(op.querySelector('.authorization__btn.locked'));

          // review: Extrae únicamente el prefijo entre corchetes usando métodos de texto seguros
          let roleTag = '';
          if (rawDesc.startsWith('[') && rawDesc.indexOf(']') > 1) {
             roleTag = rawDesc.substring(1, rawDesc.indexOf(']')).trim();
          }
          let hideOp = false;

          // review: Evalúa explícitamente la etiqueta de permisos del endpoint mediante switch
          switch (roleTag) {
            case 'ADMIN':
              hideOp = role !== 'ADMIN';
              break;

            case 'ADMIN, CASHIER':
              hideOp = role !== 'ADMIN' && role !== 'CASHIER';
              break;

            case 'CUSTOMER':
              hideOp = role !== 'CUSTOMER';
              break;

            case 'ADMIN, CASHIER, CUSTOMER':
            case 'AUTENTICADO':
              hideOp = !role;
              break;

            case 'PÚBLICO':
              hideOp = false;
              break;

            default:
              // review: Si no tiene etiqueta explícita, oculta los protegidos con candado cuando no hay sesión
              hideOp = !role && isLocked;
              break;
          }

          op.style.display = hideOp ? 'none' : '';
          if (!hideOp) visibleOpsCount++;
        });

        // Si la sección está expandida, ocultarla solo si quedó sin endpoints visibles
        if (opblocks.length > 0) {
          section.style.display = visibleOpsCount > 0 ? '' : 'none';
        } else {
          section.style.display = '';
        }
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
