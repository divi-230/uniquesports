const state = {
    products: [],
    category: "All gear",
    searchQuery: "",
    cart: JSON.parse(localStorage.getItem("uniqueSportsCart") || "{}"),
    customerSession: null,
    adminAuthenticated: false,
    couponInput: "",
    appliedCoupon: "",
    couponNotice: ""
};

function storeFetch(resource, options = {}) {
    return fetch(resource, options);
}

let adminCsrfToken = "";
let customerCsrfToken = "";
let checkoutPrefillEmail = "";
let orderStatusPoller = null;
let adminOrderPoller = null;
const authSyncChannel = typeof BroadcastChannel === "function"
    ? new BroadcastChannel("unique-sports-auth")
    : null;
const orderStatusCache = new Map();

const productGalleryExtras = {
    "Cricket Bats": [],
    "Batting Gloves": ["/images/cricket-gear-southwater.jpg", "/images/cricket-gear-sandwich.jpg"],
    "Batting Pads": ["/images/wicketkeeping-pads.jpg", "/images/cricket-gear-southwater.jpg"],
    "Cricket Helmets": ["/images/cricket-kit.jpg", "/images/cricket-gear-southwater.jpg"],
    "Abdominal Guards": ["/images/cricket-thigh-guard.jpg", "/images/cricket-gear-sandwich.jpg"],
    "Thigh Guards": ["/images/cricket-pads.jpg", "/images/cricket-gear-southwater.jpg"],
    "Arm Guards": [],
    "Chest Guards": [],
    "Red Leather Balls": ["/images/cricket-white-ball.jpg", "/images/cricket-stumps-bails.jpg"],
    "White Leather Balls": ["/images/cricket-ball.jpg", "/images/cricket-stumps-bails.jpg"],
    "Cricket Shoes": [],
    "Cricket Jerseys": [],
    "Trousers": [],
    "Tracksuits": [],
    "Cricket Kit Bags": ["/images/cricket-kit.jpg", "/images/complete-kit-supplied.jpg"],
    "Wicketkeeping Gloves": ["/images/cricket-gear-southwater.jpg", "/images/cricket-batting-gloves.jpg"],
    "Wicketkeeping Pads": ["/images/cricket-pads.jpg", "/images/cricket-gear-southwater.jpg"],
    "Stumps": ["/images/cricket-kit.jpg", "/images/cricket-ball.jpg"],
    "Complete Cricket Kits": []
};

document.documentElement.dataset.theme = localStorage.getItem("uniqueSportsTheme") === "dark" ? "dark" : "light";

function syncThemeToggle() {
    const isDark = document.documentElement.dataset.theme === "dark";
    const button = document.getElementById("theme-toggle");
    button.setAttribute("aria-pressed", String(isDark));
    button.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} mode`);
    button.querySelector(".theme-icon").textContent = isDark ? "☀" : "☾";
    button.querySelector(".theme-label").textContent = isDark ? "Light mode" : "Dark mode";
    document.querySelector('meta[name="theme-color"]').content = isDark ? "#0e1524" : "#f2f5fb";
}

const money = value => new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 0
}).format(value);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const saveCart = () => localStorage.setItem("uniqueSportsCart", JSON.stringify(state.cart));
const toast = message => {
    const element = document.getElementById("toast");
    element.textContent = message;
    element.classList.add("show");
    setTimeout(() => element.classList.remove("show"), 2300);
};

function setCustomerSession(session) {
    state.customerSession = session ? {
        name: session.name,
        email: session.email,
        phone: session.phone || "",
        deliveryAddress: session.deliveryAddress || "",
        city: session.city || "",
        state: session.state || "",
        postalCode: session.postalCode || "",
        country: session.country || ""
    } : null;
    if (session) {
        state.adminAuthenticated = false;
        adminCsrfToken = "";
    }
    customerCsrfToken = session?.csrfToken || "";
    syncAccountButton();
    renderBag();
}

function syncAccountButton() {
    const accountButton = document.getElementById("account-button");
    accountButton.textContent = state.customerSession ? state.customerSession.name :
        state.adminAuthenticated ? "Admin orders" : "Sign in";
    accountButton.title = state.customerSession?.name || "";
    accountButton.setAttribute("aria-label", state.customerSession ? `Open ${state.customerSession.name}'s account` :
        state.adminAuthenticated ? "Open admin orders" : "Sign in or create an account");
}

function setAuthRole(role) {
    if (state.customerSession) role = "customer";
    const isAdmin = role === "admin";
    document.getElementById("auth-role-switch").hidden = Boolean(state.customerSession);
    document.querySelectorAll("[data-auth-role]").forEach(button => {
        const selected = button.dataset.authRole === role;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
    });
    document.getElementById("customer-auth-panel").hidden = isAdmin;
    document.getElementById("admin-login-form").hidden = !isAdmin;
    document.getElementById("auth-title").textContent = isAdmin ? "Admin sign in." :
        state.customerSession ? "Your account." : "Welcome to the team.";
    document.querySelector(".auth-intro").textContent = isAdmin
        ? "Sign in to review customer orders and manage approvals."
        : "Sign in any time. A customer account is required before checkout.";
}

function setAuthMode(mode) {
    const isRegister = mode === "register";
    document.getElementById("customer-login-form").hidden = isRegister;
    document.getElementById("customer-register-form").hidden = !isRegister;
    document.querySelectorAll("[data-auth-mode]").forEach(button => {
        const selected = button.dataset.authMode === mode;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
    });
}

function openAuthModal(role = "customer", message = "") {
    if (state.customerSession) {
        if (role === "admin") toast("Sign out from your profile before signing in as admin.");
        location.hash = "profile";
        return;
    }
    setAuthRole(role);
    if (role === "customer") setAuthMode("login");
    document.getElementById("auth-overlay").hidden = false;
    document.getElementById(role === "admin" ? "admin-login-message" : "customer-login-message").textContent = message;
    document.getElementById("auth-close").focus();
}

function closeAuthModal() {
    document.getElementById("auth-overlay").hidden = true;
}

async function refreshAuthSession() {
    try {
        const response = await storeFetch("/api/customer/session", { cache: "no-store" });
        if (response.ok) {
            setCustomerSession(await response.json());
            return;
        }
        setCustomerSession(null);
        const adminResponse = await storeFetch("/api/admin/session", { cache: "no-store" });
        if (adminResponse.ok) {
            const session = await adminResponse.json();
            state.adminAuthenticated = true;
            adminCsrfToken = session.csrfToken;
        } else {
            state.adminAuthenticated = false;
            adminCsrfToken = "";
        }
        syncAccountButton();
    } catch {
        setCustomerSession(null);
        state.adminAuthenticated = false;
        adminCsrfToken = "";
        syncAccountButton();
    }
}

function notifyOtherTabsOfAuthChange() {
    authSyncChannel?.postMessage("session-changed");
}

async function syncAuthFromOtherTab(forceRender = false) {
    const previousCustomerEmail = state.customerSession?.email;
    const previousAdminStatus = state.adminAuthenticated;
    await refreshAuthSession();
    if (forceRender || previousCustomerEmail !== state.customerSession?.email
        || previousAdminStatus !== state.adminAuthenticated) {
        if (state.customerSession || state.adminAuthenticated) closeAuthModal();
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        renderRoute();
        window.scrollTo(scrollX, scrollY);
    }
}

function renderCheckoutAccount() {
    const signedIn = Boolean(state.customerSession);
    document.getElementById("checkout-auth-gate").hidden = signedIn;
    document.getElementById("checkout-fields").hidden = !signedIn;
    if (!signedIn) {
        if (checkoutPrefillEmail) {
            document.getElementById("checkout-form").reset();
            checkoutPrefillEmail = "";
        }
    } else {
        document.querySelector('[name="customerName"]').value = state.customerSession.name;
        document.querySelector('[name="customerEmail"]').value = state.customerSession.email;
        if (checkoutPrefillEmail !== state.customerSession.email) {
            for (const field of ["customerPhone", "deliveryAddress", "city", "state", "postalCode", "country"]) {
                document.querySelector(`[name="${field}"]`).value = state.customerSession[
                    field === "customerPhone" ? "phone" : field
                ] || (field === "country" ? "India" : "");
            }
            checkoutPrefillEmail = state.customerSession.email;
        }
    }
}

async function loadProducts() {
    const response = await storeFetch("/api/products");
    if (!response.ok) throw new Error("We couldn't load the collection. Please refresh the page.");
    state.products = await response.json();
    renderCategories();
    renderProducts();
    renderBag();
}

function renderCategories() {
    const categories = ["All gear", ...new Set(state.products.map(product => product.category))];
    document.getElementById("category-filters").innerHTML = categories.map(category =>
        `<button class="category-chip ${category === state.category ? "active" : ""}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`
    ).join("");
}

function renderProducts() {
    const query = state.searchQuery.toLocaleLowerCase();
    const products = state.products.filter(product => {
        const matchesCategory = state.category === "All gear" || product.category === state.category;
        const matchesSearch = `${product.name} ${product.category} ${product.description}`.toLocaleLowerCase().includes(query);
        return matchesCategory && matchesSearch;
    });
    document.getElementById("results-count").textContent = `${products.length} ${products.length === 1 ? "item" : "items"}`;
    document.getElementById("product-grid").innerHTML = products.length ? products.map(product => `
        <article class="product-card">
            <div class="product-image">
                <a class="product-image-link" href="#product/${product.id}" aria-label="View ${escapeHtml(product.name)} details">
                    <img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy">
                    <span class="product-category">${escapeHtml(product.category)}</span>
                </a>
                <button class="add-button" data-add="${product.id}" aria-label="Add ${escapeHtml(product.name)} to bag" ${product.stock < 1 ? "disabled" : ""}>+</button>
            </div>
            <div class="product-info">
                <a class="product-info-link" href="#product/${product.id}">
                    <h3>${escapeHtml(product.name)}</h3>
                    <p>${escapeHtml(product.description)}</p>
                    <div class="product-meta"><span class="product-price">${money(product.price)}</span>
                        <span class="stock-note">${product.stock > 0 ? `${product.stock} in stock` : "Sold out"}</span></div>
                </a>
            </div>
        </article>`).join("") : `<div class="no-results"><span>⌕</span><h3>No gear found</h3><p>Try another search or choose a different category.</p></div>`;
}

function renderProductDetail(id) {
    const container = document.getElementById("product-detail-content");
    const product = state.products.find(item => item.id === id);
    if (!product) {
        container.innerHTML = `<div class="orders-empty"><h2>We couldn't find that item.</h2><p>It may have been removed from the collection.</p><a class="button button-dark" href="#collection">Back to the collection <span>→</span></a></div>`;
        return;
    }

    const photos = [...new Set([product.imageUrl, ...(productGalleryExtras[product.name] || [])])];
    container.innerHTML = `
        <div class="product-detail-layout">
            <div class="product-gallery">
                <div class="product-photo-carousel" id="product-photo-carousel" role="region" aria-label="${escapeHtml(product.name)} photos" aria-roledescription="carousel">
                    <div class="product-photo-track" id="product-photo-track" tabindex="0">
                        ${photos.map((photo, index) => `<div class="product-photo-slide" data-photo-index="${index}"><img src="${escapeHtml(photo)}" alt="${escapeHtml(`${product.name} photo ${index + 1}`)}"></div>`).join("")}
                    </div>
                    ${photos.length > 1 ? `<button type="button" class="gallery-arrow gallery-previous" data-gallery-step="-1" aria-label="Previous photo">←</button><button type="button" class="gallery-arrow gallery-next" data-gallery-step="1" aria-label="Next photo">→</button>` : ""}
                </div>
                ${photos.length > 1 ? `<div class="product-gallery-footer">
                    <span class="gallery-position" id="gallery-position">01 / ${String(photos.length).padStart(2, "0")}</span>
                    <div class="gallery-dots" aria-label="Choose a product photo">
                        ${photos.map((photo, index) => `<button type="button" class="gallery-dot${index === 0 ? " active" : ""}" data-gallery-index="${index}" aria-label="Show photo ${index + 1}" aria-pressed="${index === 0}"></button>`).join("")}
                    </div>
                </div><p class="gallery-hint">Swipe or scroll horizontally to see every photo</p>` : ""}
            </div>
            <div class="product-detail-info">
                <span class="product-category-text">${escapeHtml(product.category)}</span>
                <h1>${escapeHtml(product.name)}</h1>
                <p class="product-detail-description">${escapeHtml(product.description)}</p>
                <div class="product-purchase-panel">
                    <span class="price-caption">Price</span>
                    <div class="detail-price">${money(product.price)}</div>
                    <div class="delivery-estimate"><span class="delivery-icon" aria-hidden="true">↗</span><div><strong>Estimated delivery: 3–5 business days</strong><p>Delivery estimate for most Indian locations; timing may vary by area.</p></div></div>
                    <p class="detail-stock ${product.stock > 0 ? "" : "out-of-stock"}">${product.stock > 0 ? `${product.stock} available` : "Currently sold out"}</p>
                    <button class="button button-dark detail-add-button" data-add="${product.id}" ${product.stock < 1 ? "disabled" : ""}>Add to bag <span>＋</span></button>
                </div>
            </div>
        </div>
        <section class="detail-reviews">
            <div class="reviews-heading"><div><div class="eyebrow"><span class="eyebrow-line"></span> CUSTOMER FEEDBACK</div><h2>Reviews</h2></div></div>
            <div class="review-empty-state">Customer reviews will appear here when available.</div>
        </section>`;

    const carousel = document.getElementById("product-photo-carousel");
    const track = document.getElementById("product-photo-track");
    track.addEventListener("scroll", () => {
        window.requestAnimationFrame(() => updateProductGallery(carousel));
    }, { passive: true });
}

function updateProductGallery(carousel) {
    if (!carousel.isConnected) return;
    const track = carousel.querySelector(".product-photo-track");
    const slides = [...track.querySelectorAll(".product-photo-slide")];
    if (!track.clientWidth || !slides.length) return;
    const currentIndex = Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth));
    const position = carousel.parentElement.querySelector(".gallery-position");
    if (!position) return;
    position.textContent =
        `${String(currentIndex + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    carousel.parentElement.querySelectorAll(".gallery-dot").forEach((dot, index) => {
        const isCurrent = index === currentIndex;
        dot.classList.toggle("active", isCurrent);
        dot.setAttribute("aria-pressed", String(isCurrent));
    });
}

function cartLines() {
    return Object.entries(state.cart).map(([id, quantity]) => {
        const product = state.products.find(item => item.id === Number(id));
        return product ? { product, quantity } : null;
    }).filter(Boolean);
}

function renderBag() {
    const lines = cartLines();
    document.getElementById("bag-layout").hidden = false;
    document.getElementById("bag-back-link").hidden = false;
    document.getElementById("bag-heading").hidden = false;
    document.getElementById("checkout-success").hidden = true;
    const count = lines.reduce((sum, line) => sum + line.quantity, 0);
    const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
    const discount = state.appliedCoupon === "WELCOME10" ? Math.round(subtotal * 10) / 100 : 0;
    document.getElementById("cart-count").textContent = count;
    document.getElementById("bag-count").textContent = `(${count})`;
    document.getElementById("bag-items").innerHTML = lines.length ? lines.map(({ product, quantity }) => `
        <article class="bag-item">
            <img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}">
            <div class="bag-item-details">
                <span class="product-category-text">${escapeHtml(product.category)}</span>
                <h2>${escapeHtml(product.name)}</h2>
                <p>${escapeHtml(product.description)}</p>
                <div class="qty-control"><button type="button" data-qty="${product.id}" data-change="-1" aria-label="Decrease quantity">−</button>
                    <span>${quantity}</span><button type="button" data-qty="${product.id}" data-change="1" aria-label="Increase quantity">+</button></div>
            </div>
            <div class="bag-item-end"><strong>${money(product.price * quantity)}</strong><button type="button" class="remove-item" data-remove="${product.id}">Remove</button></div>
        </article>`).join("") : `<div class="bag-empty"><span class="empty-bag-mark">⌑</span><h2>Your bag is waiting.</h2><p>Add a few cricket essentials and they’ll show up here.</p><a class="button button-dark" href="#collection">Explore the collection <span>→</span></a></div>`;

    document.getElementById("bag-subtotal").textContent = money(subtotal);
    document.getElementById("bag-discount").textContent = `− ${money(discount)}`;
    document.getElementById("bag-total").textContent = money(subtotal - discount);
    document.getElementById("coupon-code").value = state.couponInput;
    const couponMessage = document.getElementById("coupon-message");
    couponMessage.textContent = state.couponNotice || "WELCOME10 gives new customers 10% off.";
    couponMessage.classList.toggle("success", Boolean(state.appliedCoupon));
    document.getElementById("place-order").disabled = lines.length === 0;
    renderCheckoutAccount();
}

function showCheckoutSuccess(order, items, catalogRefreshError = "") {
    document.getElementById("bag-layout").hidden = true;
    document.getElementById("bag-back-link").hidden = true;
    document.getElementById("bag-heading").hidden = true;
    document.getElementById("checkout-success-order").textContent =
        `Order #${order.id} has been placed and is awaiting admin approval.`;
    document.getElementById("checkout-success-items").innerHTML = items.map(({ product, quantity }) => `
        <article class="checkout-success-item">
            <img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}">
            <div>
                <span>${escapeHtml(product.category)}</span>
                <h4>${escapeHtml(product.name)}</h4>
                <span>Quantity: ${quantity}</span>
            </div>
            <strong>${money(product.price * quantity)}</strong>
        </article>`).join("");
    document.getElementById("checkout-success-total").textContent = money(order.total);
    const refreshMessage = document.getElementById("checkout-success-refresh-message");
    refreshMessage.textContent = catalogRefreshError
        ? `Your order is confirmed, but the product list could not be refreshed: ${catalogRefreshError}`
        : "";
    refreshMessage.hidden = !catalogRefreshError;
    const successView = document.getElementById("checkout-success");
    successView.hidden = false;
    successView.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start"
    });
}

async function renderOrders({ notifyApproval = false } = {}) {
    const container = document.getElementById("orders-list");
    const refreshMessage = document.getElementById("orders-refresh-message");
    refreshMessage.textContent = "";
    if (!state.customerSession) {
        container.innerHTML = `<div class="orders-empty"><h2>Sign in to view your orders.</h2><p>Your order history is saved to your customer account.</p><button class="button button-dark" type="button" data-open-auth="customer">Customer sign in <span>→</span></button></div>`;
        return;
    }

    const response = await storeFetch("/api/orders", { cache: "no-store" });
    if (response.status === 401) {
        setCustomerSession(null);
        container.innerHTML = `<div class="orders-empty"><h2>Your session has expired.</h2><p>Sign in again to view your order history.</p><button class="button button-dark" type="button" data-open-auth="customer">Customer sign in <span>→</span></button></div>`;
        return;
    }
    const availableOrders = await response.json();
    if (!response.ok) throw new Error(availableOrders.message || "Your orders could not be loaded.");
    availableOrders.forEach(order => {
        const previousStatus = orderStatusCache.get(order.id);
        if (notifyApproval && previousStatus === "PENDING" && order.status === "CONFIRMED") {
            toast(`Order #${order.id} is confirmed.`);
        }
        orderStatusCache.set(order.id, order.status);
    });
    container.innerHTML = availableOrders.length ? `<div class="orders-list">${availableOrders.map(order => `
        <article class="order-card">
            <div class="order-card-heading"><div><span class="eyebrow">ORDER #${order.id}</span><strong>${new Date(order.createdAt).toLocaleDateString()}</strong></div>
                <span class="order-status ${order.status === "CANCELLED" ? "cancelled" : ""}">${escapeHtml(order.status)}</span></div>
            ${order.status === "PENDING" ? `<p class="order-confirmation-note">Awaiting store approval. This page will update once your order is confirmed.</p>` : order.status === "CONFIRMED" ? `<p class="order-confirmation-note confirmed">Approved by the store — your order is confirmed.</p>` : ""}
            <div class="order-products">${order.items.map(item => `<div><span>${escapeHtml(item.productName)} × ${item.quantity}</span><strong>${money(item.unitPrice * item.quantity)}</strong></div>`).join("")}</div>
                        <div class="order-address"><span class="eyebrow">DELIVERING TO</span><p>${escapeHtml([order.deliveryAddress, order.city, order.state, order.postalCode, order.country].filter(Boolean).join(", "))}</p>${order.customerPhone ? `<p>Phone: ${escapeHtml(order.customerPhone)}</p>` : ""}</div>
            <div class="order-card-footer"><span>${escapeHtml(order.paymentMethod.replaceAll("_", " "))}</span><strong>${money(order.total)}</strong>
                ${["PENDING", "CONFIRMED"].includes(order.status) ? `<button type="button" class="cancel-order" data-cancel-order="${order.id}">Cancel order</button>` : ""}</div>
        </article>`).join("")}</div>` : `<div class="orders-empty"><h2>No orders just yet.</h2><p>Your placed orders will appear here after checkout.</p><a class="button button-dark" href="#collection">Shop cricket gear <span>→</span></a></div>`;
}

async function renderProfile() {
    const gate = document.getElementById("profile-auth-gate");
    const content = document.getElementById("profile-content");
    const message = document.getElementById("profile-message");
    const form = document.getElementById("customer-profile-form");
    message.textContent = "";
    if (!state.customerSession) {
        gate.hidden = false;
        content.hidden = true;
        return;
    }

    gate.hidden = true;
    content.hidden = false;
    applyProfileToForm(state.customerSession, form);
    try {
        const response = await storeFetch("/api/customer/profile", { cache: "no-store" });
        if (response.status === 401) {
            setCustomerSession(null);
            gate.hidden = false;
            content.hidden = true;
            return;
        }
        if (response.status === 404) {
            throw new Error("The running app does not have the customer profile service yet. Restart UniqueSportsApplication and reload.");
        }
        const profile = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(profile.message || "Your profile could not be loaded.");
        applyProfileToForm(profile, form);
    } catch (error) {
        message.textContent = error.message || "Your profile could not be loaded.";
    }
}

function applyProfileToForm(profile, form) {
    for (const field of ["name", "email", "phone", "deliveryAddress", "city", "state", "postalCode", "country"]) {
        form.elements.namedItem(field).value = profile[field] || "";
    }
}

function showProfileError(error) {
    document.getElementById("profile-message").textContent =
        error.message || "Your profile could not be loaded.";
}

function startOrderStatusPolling() {
    if (orderStatusPoller !== null) return;
    orderStatusPoller = window.setInterval(() => {
        if (location.hash !== "#orders") {
            stopOrderStatusPolling();
            return;
        }
        renderOrders({ notifyApproval: true }).catch(error => {
            document.getElementById("orders-refresh-message").textContent =
                error.message || "Order status could not be refreshed.";
        });
    }, 8000);
}

function stopOrderStatusPolling() {
    if (orderStatusPoller === null) return;
    window.clearInterval(orderStatusPoller);
    orderStatusPoller = null;
}

function showOrderStatusError(error) {
    document.getElementById("orders-refresh-message").textContent =
        error.message || "Order status could not be refreshed.";
}

async function renderAdmin() {
    const dashboard = document.getElementById("admin-dashboard");
    dashboard.hidden = true;
    try {
        const response = await storeFetch("/api/admin/session", { cache: "no-store" });
        if (response.ok) {
            const session = await response.json();
            adminCsrfToken = session.csrfToken;
            state.adminAuthenticated = true;
            syncAccountButton();
            dashboard.hidden = false;
            try {
                await loadAdminOrders();
            } catch (error) {
                document.getElementById("admin-orders-message").textContent = error.message;
            }
            if (state.adminAuthenticated) startAdminOrderPolling();
        } else if (response.status === 401) {
            showAdminLogin("Sign in to open the admin order workspace.");
        } else {
            const result = await response.json().catch(() => ({}));
            showAdminLogin(result.message || "We couldn't verify the admin session.");
        }
    } catch {
        showAdminLogin("The admin service is unavailable. Please try again.");
    }
}

function showAdminLogin(messageText) {
    stopAdminOrderPolling();
    adminCsrfToken = "";
    state.adminAuthenticated = false;
    syncAccountButton();
    document.getElementById("admin-dashboard").hidden = true;
    openAuthModal("admin", messageText);
}

function startAdminOrderPolling() {
    if (adminOrderPoller !== null) return;
    adminOrderPoller = window.setInterval(() => {
        if (location.hash !== "#admin" || !state.adminAuthenticated) {
            stopAdminOrderPolling();
            return;
        }
        if (document.visibilityState !== "visible") return;
        loadAdminOrders().catch(error => {
            if (state.adminAuthenticated) {
                document.getElementById("admin-orders-message").textContent =
                    error.message || "Orders could not be refreshed.";
            }
        });
    }, 10000);
}

function stopAdminOrderPolling() {
    if (adminOrderPoller === null) return;
    window.clearInterval(adminOrderPoller);
    adminOrderPoller = null;
}

async function loadAdminOrders() {
    const response = await storeFetch("/api/admin/orders", { cache: "no-store" });
    if (response.status === 401) {
        showAdminLogin("Your admin session has expired. Sign in again.");
        throw new Error("Your admin session has expired. Sign in again.");
    }
    const orders = await response.json();
    if (!response.ok) throw new Error(orders.message || "Orders could not be loaded.");
    renderAdminOrders(orders);
}

function renderAdminOrders(orders) {
    const pending = orders.filter(order => order.status === "PENDING").length;
    const orderValue = orders.filter(order => order.status !== "CANCELLED")
        .reduce((sum, order) => sum + Number(order.total), 0);
    document.getElementById("admin-total-orders").textContent = orders.length;
    document.getElementById("admin-pending-orders").textContent = pending;
    document.getElementById("admin-order-value").textContent = money(orderValue);
    document.getElementById("admin-order-count").textContent = `${orders.length} ${orders.length === 1 ? "order" : "orders"}`;
    document.getElementById("admin-orders-message").textContent = "";
    document.getElementById("admin-orders-list").innerHTML = orders.length ? orders.map(order => {
        const addressParts = [order.deliveryAddress, order.city, order.state, order.postalCode, order.country]
            .filter(Boolean).map(escapeHtml);
        const statusClass = order.status === "CANCELLED" ? "cancelled" : "";
        return `<article class="admin-order-card">
            <div class="admin-order-head">
                <div><strong>ORDER #${order.id}</strong><span class="admin-order-date">${new Date(order.createdAt).toLocaleString()}</span></div>
                <span class="admin-order-status ${statusClass}">${escapeHtml(order.status)}</span>
                <span class="admin-order-total">${money(order.total)}</span>
            </div>
            <div class="admin-order-content">
                <div class="admin-customer-block">
                    <div class="admin-block-label">CUSTOMER & DELIVERY</div>
                    <div class="admin-customer-name">${escapeHtml(order.customerName || "Customer")}</div>
                    <span class="admin-contact-line">${escapeHtml(order.customerEmail || "No email provided")}</span>
                    <span class="admin-contact-line">${escapeHtml(order.customerPhone || "No phone captured")}</span>
                    <address class="admin-address"><strong>SHIP TO</strong><br>${addressParts.length ? addressParts.join("<br>") : "Address was not captured for this order."}</address>
                </div>
                <div class="admin-items-block">
                    <div class="admin-block-label">ITEMS IN THIS ORDER</div>
                    ${order.items.map(item => `<div class="admin-item-row"><span>${escapeHtml(item.productName)} × ${item.quantity}</span><strong>${money(item.unitPrice * item.quantity)}</strong></div>`).join("")}
                </div>
            </div>
            <div class="admin-order-foot">
                <span class="admin-payment">PAYMENT · ${escapeHtml(order.paymentMethod.replaceAll("_", " "))}</span>
                ${order.couponCode ? `<span class="admin-payment">COUPON · ${escapeHtml(order.couponCode)}</span>` : ""}
                ${order.status === "PENDING" ? `<button type="button" class="admin-approve-button" data-admin-approve="${order.id}">Approve order →</button>` : ""}
            </div>
        </article>`;
    }).join("") : `<div class="admin-empty-state"><strong>No orders yet</strong>Customer orders will appear here when they check out.</div>`;
}

async function approveAdminOrder(id, button) {
    button.disabled = true;
    document.getElementById("admin-orders-message").textContent = "";
    try {
        const response = await storeFetch(`/api/admin/orders/${id}/approve`, {
            method: "POST",
            headers: { "X-Admin-CSRF": adminCsrfToken }
        });
        if (response.status === 401) {
            showAdminLogin("Your admin session has expired. Sign in again.");
            return;
        }
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || "This order couldn't be approved.");
        await loadAdminOrders();
        toast(`Order #${id} approved.`);
    } catch (error) {
        button.disabled = false;
        document.getElementById("admin-orders-message").textContent = error.message;
    }
}

function renderRoute() {
    const route = location.hash.slice(1);
    const isBag = route === "bag";
    const isProfile = route === "profile";
    const isOrders = route === "orders";
    const isAdmin = route === "admin";
    const productRoute = route.match(/^product\/(\d+)$/);
    const productId = productRoute ? Number(productRoute[1]) : null;
    const isProduct = productId !== null;
    document.getElementById("home-view").hidden = isBag || isProfile || isOrders || isProduct || isAdmin;
    document.getElementById("bag-view").hidden = !isBag;
    document.getElementById("profile-view").hidden = !isProfile;
    document.getElementById("orders-view").hidden = !isOrders;
    document.getElementById("product-view").hidden = !isProduct;
    document.getElementById("admin-view").hidden = !isAdmin;
    if (!isOrders) stopOrderStatusPolling();
    if (!isAdmin) stopAdminOrderPolling();

    if (isBag) {
        renderBag();
        window.scrollTo(0, 0);
    } else if (isProfile) {
        void renderProfile().catch(showProfileError);
        window.scrollTo(0, 0);
    } else if (isOrders) {
        void renderOrders({ notifyApproval: true }).catch(showOrderStatusError);
        startOrderStatusPolling();
        window.scrollTo(0, 0);
    } else if (isProduct) {
        renderProductDetail(productId);
        window.scrollTo(0, 0);
    } else if (isAdmin) {
        void renderAdmin();
        window.scrollTo(0, 0);
    } else if (route) {
        requestAnimationFrame(() => document.getElementById(route)?.scrollIntoView());
    } else {
        window.scrollTo(0, 0);
    }
}

document.addEventListener("click", async event => {
    const openAuth = event.target.closest("[data-open-auth]");
    if (openAuth) openAuthModal(openAuth.dataset.openAuth || "customer");
    const galleryControl = event.target.closest("[data-gallery-step], [data-gallery-index]");
    if (galleryControl) {
        const carousel = galleryControl.closest(".product-gallery").querySelector(".product-photo-carousel");
        const track = carousel.querySelector(".product-photo-track");
        const slides = [...track.querySelectorAll(".product-photo-slide")];
        const currentIndex = Math.round(track.scrollLeft / track.clientWidth);
        const nextIndex = galleryControl.hasAttribute("data-gallery-step")
            ? Math.max(0, Math.min(slides.length - 1, currentIndex + Number(galleryControl.dataset.galleryStep)))
            : Number(galleryControl.dataset.galleryIndex);
        track.scrollTo({
            left: nextIndex * track.clientWidth,
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
        });
    }
    const category = event.target.closest("[data-category]");
    if (category) {
        state.category = category.dataset.category;
        renderCategories();
        renderProducts();
    }
    const add = event.target.closest("[data-add]");
    if (add) {
        const id = add.dataset.add;
        const product = state.products.find(item => item.id === Number(id));
        if (state.cart[id] >= product.stock) return toast("That's all the available stock for this item.");
        state.cart[id] = (state.cart[id] || 0) + 1;
        saveCart();
        renderBag();
        add.classList.remove("just-added");
        void add.offsetWidth;
        add.classList.add("just-added");
        add.textContent = "✓";
        add.setAttribute("aria-label", `${product.name} added to bag`);
        window.setTimeout(() => {
            add.classList.remove("just-added");
            add.textContent = "+";
            add.setAttribute("aria-label", `Add ${product.name} to bag`);
        }, 700);
        toast(`${product.name} added to your bag`);
    }
    const quantity = event.target.closest("[data-qty]");
    if (quantity) {
        const id = quantity.dataset.qty;
        const next = (state.cart[id] || 0) + Number(quantity.dataset.change);
        const product = state.products.find(item => item.id === Number(id));
        if (next > product.stock) return toast("That's all the available stock for this item.");
        if (next < 1) delete state.cart[id]; else state.cart[id] = next;
        saveCart();
        renderBag();
    }
    const remove = event.target.closest("[data-remove]");
    if (remove) {
        delete state.cart[remove.dataset.remove];
        saveCart();
        renderBag();
    }
    if (event.target.closest("#apply-coupon")) {
        const code = document.getElementById("coupon-code").value.trim().toUpperCase();
        state.couponInput = code;
        state.appliedCoupon = code === "WELCOME10" ? code : "";
        state.couponNotice = !code ? "Enter a coupon code to apply it."
            : state.appliedCoupon ? "10% preview applied. We’ll confirm first-order eligibility with your email."
                : "That coupon code isn’t valid.";
        renderBag();
    }
    const cancel = event.target.closest("[data-cancel-order]");
    if (cancel) await cancelOrder(cancel.dataset.cancelOrder, cancel);
    const approve = event.target.closest("[data-admin-approve]");
    if (approve) await approveAdminOrder(approve.dataset.adminApprove, approve);
});

document.getElementById("theme-toggle").addEventListener("click", () => {
    const isDark = document.documentElement.dataset.theme !== "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    localStorage.setItem("uniqueSportsTheme", isDark ? "dark" : "light");
    syncThemeToggle();
});

document.getElementById("account-button").addEventListener("click", () => {
    if (state.customerSession) {
        location.hash = "profile";
        return;
    }
    if (state.adminAuthenticated && !state.customerSession) {
        location.hash = "admin";
        return;
    }
    openAuthModal("customer");
});

document.getElementById("checkout-signin-button").addEventListener("click", () => openAuthModal("customer"));
document.getElementById("auth-close").addEventListener("click", closeAuthModal);
document.getElementById("auth-overlay").addEventListener("click", event => {
    if (event.target.id === "auth-overlay") closeAuthModal();
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !document.getElementById("auth-overlay").hidden) closeAuthModal();
});
document.querySelectorAll("[data-auth-role]").forEach(button => {
    button.addEventListener("click", () => setAuthRole(button.dataset.authRole));
});
document.querySelectorAll("[data-auth-mode]").forEach(button => {
    button.addEventListener("click", () => setAuthMode(button.dataset.authMode));
});

document.getElementById("customer-login-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.getElementById("customer-login-message");
    const submit = form.querySelector("[type=submit]");
    message.textContent = "";
    submit.disabled = true;
    try {
        const response = await storeFetch("/api/customer/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
            cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || "Sign-in failed.");
        setCustomerSession(result);
        notifyOtherTabsOfAuthChange();
        form.reset();
        closeAuthModal();
        toast(`Signed in as ${result.name}`);
        if (location.hash === "#orders") void renderOrders().catch(showOrderStatusError);
        if (location.hash === "#profile") void renderProfile().catch(showProfileError);
    } catch (error) {
        message.textContent = error.message;
    } finally {
        submit.disabled = false;
    }
});

document.getElementById("customer-register-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.getElementById("customer-register-message");
    const submit = form.querySelector("[type=submit]");
    message.textContent = "";
    submit.disabled = true;
    try {
        const response = await storeFetch("/api/customer/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
            cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
            if (response.status === 404) {
                throw new Error("The running app does not have the account-creation endpoint yet. Restart UniqueSportsApplication, reload the page, and try again.");
            }
            if (response.status >= 500) {
                throw new Error("The server could not create your account because of a server or database problem. Please try again shortly.");
            }
            if (response.status === 409 && !result.message) {
                throw new Error("This email may already be registered. Try signing in or use another email.");
            }
            if (response.status === 429) {
                throw new Error("Too many account requests. Please wait a few minutes and try again.");
            }
            throw new Error(result.message || `Account creation failed (HTTP ${response.status}). Check your details and try again.`);
        }
        setCustomerSession(result);
        notifyOtherTabsOfAuthChange();
        form.reset();
        closeAuthModal();
        toast("Your customer account is ready.");
        if (location.hash === "#orders") void renderOrders().catch(showOrderStatusError);
        if (location.hash === "#profile") void renderProfile().catch(showProfileError);
    } catch (error) {
        message.textContent = error instanceof TypeError
            ? "Could not reach the account service. Check your connection and try again."
            : error.message;
    } finally {
        submit.disabled = false;
    }
});

document.getElementById("customer-profile-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.getElementById("profile-message");
    const submit = document.getElementById("save-profile");
    message.textContent = "";
    message.classList.remove("success");
    submit.disabled = true;
    const profileRequest = Object.fromEntries(new FormData(form));
    delete profileRequest.email;
    try {
        const response = await storeFetch("/api/customer/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json", "X-Customer-CSRF": customerCsrfToken },
            body: JSON.stringify(profileRequest),
            cache: "no-store"
        });
        if (response.status === 404) {
            throw new Error("The running app does not have the customer profile service yet. Restart UniqueSportsApplication and try again.");
        }
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
            setCustomerSession(null);
            document.getElementById("profile-auth-gate").hidden = false;
            document.getElementById("profile-content").hidden = true;
            return;
        }
        if (!response.ok) throw new Error(result.message || "Your profile could not be saved.");
        checkoutPrefillEmail = "";
        setCustomerSession({ ...state.customerSession, ...result, csrfToken: customerCsrfToken });
        notifyOtherTabsOfAuthChange();
        applyProfileToForm(result, form);
        message.textContent = "Your profile has been saved.";
        message.classList.add("success");
    } catch (error) {
        message.textContent = error.message || "Your profile could not be saved.";
    } finally {
        submit.disabled = false;
    }
});

document.getElementById("profile-logout").addEventListener("click", async () => {
    try {
        const response = await storeFetch("/api/customer/logout", {
            method: "POST",
            headers: { "X-Customer-CSRF": customerCsrfToken },
            cache: "no-store"
        });
        if (!response.ok) throw new Error("Could not sign out. Please try again.");
        setCustomerSession(null);
        notifyOtherTabsOfAuthChange();
        closeAuthModal();
        if (location.hash === "#orders") void renderOrders();
        if (location.hash === "#profile") void renderProfile();
        toast("You are signed out.");
    } catch (error) {
        document.getElementById("profile-message").textContent = error.message;
    }
});

document.getElementById("product-search").addEventListener("input", event => {
    state.searchQuery = event.target.value.trim();
    renderProducts();
});

document.getElementById("coupon-code").addEventListener("input", event => {
    state.couponInput = event.target.value;
    state.appliedCoupon = "";
    state.couponNotice = "";
});

document.getElementById("admin-login-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = document.getElementById("admin-login-submit");
    const message = document.getElementById("admin-login-message");
    const credentials = Object.fromEntries(new FormData(form));
    message.textContent = "";
    submit.disabled = true;
    try {
        const response = await storeFetch("/api/admin/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(credentials),
            cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || "Sign-in failed.");
        adminCsrfToken = result.csrfToken;
        setCustomerSession(null);
        state.adminAuthenticated = true;
        syncAccountButton();
        notifyOtherTabsOfAuthChange();
        form.reset();
        closeAuthModal();
        if (location.hash === "#admin") await renderAdmin();
        else location.hash = "admin";
    } catch (error) {
        message.textContent = error.message;
    } finally {
        submit.disabled = false;
    }
});

document.getElementById("admin-refresh").addEventListener("click", async () => {
    const message = document.getElementById("admin-orders-message");
    message.textContent = "";
    try {
        await loadAdminOrders();
    } catch (error) {
        message.textContent = error.message;
    }
});

document.getElementById("admin-logout").addEventListener("click", async () => {
    const message = document.getElementById("admin-orders-message");
    try {
        const response = await storeFetch("/api/admin/logout", {
            method: "POST",
            headers: { "X-Admin-CSRF": adminCsrfToken },
            cache: "no-store"
        });
        if (response.status === 401) {
            showAdminLogin("Your admin session has expired. Sign in again.");
            return;
        }
        if (!response.ok) throw new Error("Could not sign out. Please refresh and try again.");
        adminCsrfToken = "";
        state.adminAuthenticated = false;
        stopAdminOrderPolling();
        syncAccountButton();
        notifyOtherTabsOfAuthChange();
        document.getElementById("admin-dashboard").hidden = true;
        closeAuthModal();
        location.hash = "collection";
        toast("You are signed out.");
    } catch (error) {
        message.textContent = error.message;
    }
});

syncThemeToggle();

authSyncChannel?.addEventListener("message", event => {
    if (event.data === "session-changed") void syncAuthFromOtherTab(true);
});
window.addEventListener("focus", () => void syncAuthFromOtherTab());

document.getElementById("checkout-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!state.customerSession) {
        openAuthModal("customer", "Sign in or create an account before placing your order.");
        return;
    }
    const message = document.getElementById("form-message");
    const submit = form.querySelector("[type=submit]");
    const data = Object.fromEntries(new FormData(form));
    const purchasedItems = cartLines();
    const payload = {
        ...data,
        couponCode: state.appliedCoupon || null,
        items: purchasedItems.map(({ product, quantity }) => ({ productId: product.id, quantity }))
    };
    submit.disabled = true;
    message.textContent = "";
    message.classList.remove("success");
    try {
        const response = await storeFetch("/api/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Customer-CSRF": customerCsrfToken },
            body: JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
            setCustomerSession(null);
            openAuthModal("customer", result.message || "Sign in again before placing your order.");
            return;
        }
        if (!response.ok) throw new Error(result.message || "We couldn't place your order.");
        state.cart = {};
        state.couponInput = "";
        state.appliedCoupon = "";
        state.couponNotice = "";
        saveCart();
        form.reset();
        let catalogRefreshError = "";
        try {
            await loadProducts();
        } catch (error) {
            catalogRefreshError = error.message || "Product availability could not be refreshed.";
        }
        showCheckoutSuccess(result, purchasedItems, catalogRefreshError);
        toast(`Order #${result.id} placed — awaiting admin approval`);
    } catch (error) {
        message.textContent = error.message;
    } finally {
        submit.disabled = cartLines().length === 0;
    }
});

async function cancelOrder(id, button) {
    button.disabled = true;
    try {
        const response = await storeFetch(`/api/orders/${id}/cancel`, {
            method: "POST",
            headers: { "X-Customer-CSRF": customerCsrfToken }
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Order cancellation failed.");
        await renderOrders();
        await loadProducts();
        toast(`Order #${id} cancelled. Stock has been updated.`);
    } catch (error) {
        button.disabled = false;
        toast(error.message);
    }
}

window.addEventListener("hashchange", renderRoute);
Promise.all([loadProducts(), refreshAuthSession()]).then(() => {
    renderBag();
    renderRoute();
}).catch(error => {
    document.getElementById("product-grid").innerHTML = `<p class="loading">${escapeHtml(error.message)}</p>`;
});

const INDIAN_STATES = ["Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh","Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal","Andaman and Nicobar Islands","Chandigarh","Dadra and Nagar Haveli and Daman and Diu","Delhi","Jammu and Kashmir","Ladakh","Lakshadweep","Puducherry"];
document.querySelectorAll('select[name="state"]').forEach(select => {
    select.innerHTML = '<option value="">Select state</option>' + INDIAN_STATES.map(name => `<option value="${name}">${name}</option>`).join("");
});

// Automatically find city and state from Indian PIN code
function setupPostalLookup(formId, messageId) {
    const form = document.getElementById(formId);
    if (!form) return;

    const postalInput = form.elements.namedItem("postalCode");
    const cityInput = form.elements.namedItem("city");
    const stateInput = form.elements.namedItem("state");
    const message = document.getElementById(messageId);

    if (!postalInput || !cityInput || !stateInput) return;

    let controller = null;

    postalInput.addEventListener("input", async () => {
        const pin = postalInput.value.trim();

        if (controller) controller.abort();

        cityInput.value = "";
        stateInput.value = "";

        if (!/^[1-9][0-9]{5}$/.test(pin)) {
            if (message) message.textContent = "";
            return;
        }

        controller = new AbortController();
        const currentController = controller;

        if (message) message.textContent = "Finding location...";

        try {
            const response = await fetch(
                `https://api.postalpincode.in/pincode/${pin}`,
                { signal: currentController.signal }
            );

            if (!response.ok) {
                throw new Error("Lookup failed");
            }

            const data = await response.json();

            const result = data[0];

            if (result.Status !== "Success" ||
                !result.PostOffice?.length) {
                if (message) message.textContent = "Invalid PIN code";
                return;
            }

            const location = result.PostOffice[0];

            cityInput.value = location.District || "";

            if (stateInput.tagName === "SELECT") {
                const option = [...stateInput.options].find(
                    item => item.value.toLowerCase() ===
                        location.State.toLowerCase()
                );

                stateInput.value = option ? option.value : "";
            } else {
                stateInput.value = location.State || "";
            }

            if (message) {
                message.textContent =
                    `Location found: ${location.District}, ${location.State}`;
            }

        } catch (error) {
            if (error.name === "AbortError") return;

            if (message) {
                message.textContent =
                    "Unable to fetch location. Enter manually.";
            }
        }
    });
}

setupPostalLookup("checkout-form", "checkout-pin-message");
setupPostalLookup("customer-profile-form", "profile-pin-message");
