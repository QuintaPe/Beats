// GENERADO por scripts/build-middleware.mjs a partir de src/edge/middleware.ts. No editar a mano.
// ../../packages/shared/dist/constants.js
var MB = 1048576;
var UPLOAD_RULES = {
	cover: {
		mimeTypes: [
			"image/jpeg",
			"image/png",
			"image/webp",
			"image/avif"
		],
		maxBytes: 5 * MB,
		label: "Portada"
	},
	audio: {
		mimeTypes: [
			"audio/mpeg",
			"audio/wav",
			"audio/x-wav",
			"audio/wave"
		],
		maxBytes: 300 * MB,
		label: "Audio original"
	},
	stems: {
		mimeTypes: ["application/zip", "application/x-zip-compressed"],
		maxBytes: 2048 * MB,
		label: "Stems (ZIP)"
	},
	voice_tag: {
		mimeTypes: [
			"audio/mpeg",
			"audio/wav",
			"audio/x-wav",
			"audio/wave"
		],
		maxBytes: 10 * MB,
		label: "Voice tag"
	},
	preview: {
		mimeTypes: ["audio/mpeg"],
		maxBytes: 30 * MB,
		label: "Demo (MP3)"
	},
	document: {
		mimeTypes: ["application/zip", "application/x-zip-compressed"],
		maxBytes: 2048 * MB,
		label: "Archivo del producto (ZIP)"
	}
};
var PRODUCT_TYPE_LABELS = {
	drumkit: "Drumkit",
	vocal_template: "Plantilla vocal",
	other: "Producto digital"
};
UPLOAD_RULES.stems.mimeTypes;
// src/lib/format.ts
function formatKeyLong(root, mode) {
	if (!root) return null;
	return `${root} ${mode === "minor" ? "menor" : "mayor"}`;
}
new Intl.DateTimeFormat("es-ES", {
	day: "numeric",
	month: "short",
	year: "numeric"
});
new Intl.DateTimeFormat("es-ES", {
	dateStyle: "medium",
	timeStyle: "short"
});
// src/lib/routeMeta.ts
/** Tamaño de las imágenes para compartir que genera la API (ADR-0016). */
var SHARE_IMAGE_SIZE = [1200, 630];
var fullTitle = (title, siteName) => siteName && title !== siteName ? `${title} · ${siteName}` : title;
/** Portada (Fase 10). */
var homeMeta = (s) => ({
	title: "Servicios musicales y producción",
	path: "/",
	description: `Grabación, mezcla, mastering y producción en Palma de Mallorca y online. Drumkits, plantillas vocales y beats de ${s.producerName}.`
});
var catalogMeta = () => ({
	title: "Catálogo de beats",
	path: "/beats",
	description: "Explora todos los instrumentales: filtra por género, BPM y tonalidad y escucha las previews al instante."
});
var licensesMeta = () => ({
	title: "Licencias",
	path: "/licencias",
	description: "Compara las licencias disponibles: archivos incluidos, límites de uso y condiciones completas."
});
/** La descripción es la entradilla fija de la página (`features/about/story.ts`). */
var aboutMeta = (lead) => ({
	title: "Sobre nosotros",
	path: "/sobre-nosotros",
	description: lead.slice(0, 155)
});
var contactMeta = () => ({
	title: "Contacto",
	path: "/contacto",
	description: "Escríbenos para consultar un servicio, reservar una sesión de estudio, pedir un beat personalizado o resolver dudas."
});
/** Rutas públicas de cada categoría de servicio (D-42). */
var SERVICE_PATHS = {
	online: "/servicios-online",
	studio: "/estudio"
};
var SERVICE_PAGE = {
	online: {
		title: "Servicios online",
		intro: "servicesOnlineIntro",
		fallback: "Mezcla, mastering, plantillas vocales y beats personalizados a distancia. Consulta precios y escríbenos."
	},
	studio: {
		title: "Estudio de grabación",
		intro: "servicesStudioIntro",
		fallback: "Sesiones de grabación con mezcla y mastering incluidos. Consulta los paquetes y reserva tu sesión."
	}
};
/**
* Páginas de servicios. JSON-LD: lista de `Service` con su oferta cuando hay precio fijo («Consultar» no lleva
* precio). Los servicios no se venden en la web: no hay `availability` ni enlace de compra.
*/
function servicesMeta(category, s, services, siteUrl) {
	const page = SERVICE_PAGE[category];
	const path = SERVICE_PATHS[category];
	const intro = s[page.intro].split(/\n\s*\n/)[0].trim();
	return {
		title: page.title,
		path,
		description: intro ? clip(intro) : page.fallback,
		jsonLd: services.length > 0 ? {
			"@context": "https://schema.org",
			"@type": "ItemList",
			name: page.title,
			url: `${siteUrl}${path}`,
			itemListElement: services.map((sv, i) => ({
				"@type": "ListItem",
				position: i + 1,
				item: {
					"@type": "Service",
					name: sv.subtitle ? `${sv.title} (${sv.subtitle})` : sv.title,
					description: sv.summary || void 0,
					provider: {
						"@type": "Organization",
						name: s.producerName,
						url: siteUrl
					},
					...sv.priceCents !== null ? { offers: {
						"@type": "Offer",
						price: (sv.priceCents / 100).toFixed(2),
						priceCurrency: "EUR",
						...sv.priceLabel ? { description: sv.priceLabel } : {}
					} } : {}
				}
			}))
		} : void 0
	};
}
var clip = (text) => text.length > 155 ? `${text.slice(0, 154).trimEnd()}…` : text;
/** Oferta schema.org de un producto digital: siempre disponible (no se agota ni es exclusivo). */
var productOffer = (p, url) => ({
	"@type": "Offer",
	price: (p.priceCents / 100).toFixed(2),
	priceCurrency: p.currency.toUpperCase(),
	availability: "https://schema.org/InStock",
	url
});
/** `/productos` (Fase 9): lista de `Product` con precio. */
function productsMeta(s, products, siteUrl) {
	const intro = s.productsIntro.split(/\n\s*\n/)[0].trim();
	return {
		title: "Productos",
		path: "/productos",
		description: intro ? clip(intro) : "Drumkits y plantillas vocales listos para descargar después de la compra.",
		jsonLd: products.length > 0 ? {
			"@context": "https://schema.org",
			"@type": "ItemList",
			name: "Productos",
			url: `${siteUrl}/productos`,
			itemListElement: products.map((p, i) => ({
				"@type": "ListItem",
				position: i + 1,
				item: {
					"@type": "Product",
					name: p.title,
					description: p.summary || void 0,
					image: p.coverUrl ?? void 0,
					url: `${siteUrl}/productos/${p.slug}`,
					offers: productOffer(p, `${siteUrl}/productos/${p.slug}`)
				}
			}))
		} : void 0
	};
}
function productMeta(p, siteName, siteUrl) {
	const url = `${siteUrl}/productos/${p.slug}`;
	const description = clip(p.summary || `${PRODUCT_TYPE_LABELS[p.type]} de ${siteName}: escucha la demo y descárgalo al momento tras la compra.`);
	return {
		title: p.title,
		path: `/productos/${p.slug}`,
		description,
		image: p.shareImageUrl,
		imageSize: SHARE_IMAGE_SIZE,
		imageAlt: `${p.title} · ${PRODUCT_TYPE_LABELS[p.type]}`,
		jsonLd: {
			"@context": "https://schema.org",
			"@type": "Product",
			name: p.title,
			description,
			image: p.coverUrl ?? void 0,
			url,
			category: PRODUCT_TYPE_LABELS[p.type],
			brand: {
				"@type": "Brand",
				name: siteName
			},
			offers: productOffer(p, url)
		}
	};
}
function beatMeta(beat, siteName, siteUrl) {
	const key = formatKeyLong(beat.keyRoot, beat.keyMode);
	const description = beat.description?.slice(0, 155) || `${beat.title}: instrumental ${beat.genre?.name ?? ""} a ${beat.bpm} BPM${key ? ` en ${key}` : ""}. Escucha la preview y elige tu licencia.`;
	const prices = beat.licenses.map((l) => l.priceCents);
	return {
		title: `${beat.title} · ${beat.bpm} BPM`,
		path: `/beats/${beat.slug}`,
		description,
		image: beat.shareImageUrl,
		imageSize: SHARE_IMAGE_SIZE,
		imageAlt: `${beat.title} · ${beat.bpm} BPM`,
		jsonLd: prices.length > 0 ? {
			"@context": "https://schema.org",
			"@type": "Product",
			name: beat.title,
			description,
			image: beat.coverUrl ?? void 0,
			url: `${siteUrl}/beats/${beat.slug}`,
			brand: {
				"@type": "Brand",
				name: siteName
			},
			offers: {
				"@type": "AggregateOffer",
				priceCurrency: beat.currency.toUpperCase(),
				lowPrice: (Math.min(...prices) / 100).toFixed(2),
				highPrice: (Math.max(...prices) / 100).toFixed(2),
				offerCount: prices.length,
				availability: beat.availability === "available" ? "https://schema.org/InStock" : "https://schema.org/SoldOut"
			}
		} : void 0
	};
}
function headTags(meta, siteName, siteUrl) {
	const title = fullTitle(meta.title, siteName);
	const url = meta.path !== void 0 ? `${siteUrl}${meta.path}` : void 0;
	const tags = [{
		tag: "title",
		text: title
	}];
	if (meta.description) tags.push({
		tag: "meta",
		attrs: {
			name: "description",
			content: meta.description
		}
	});
	if (url) tags.push({
		tag: "link",
		attrs: {
			rel: "canonical",
			href: url
		}
	});
	tags.push({
		tag: "meta",
		attrs: {
			property: "og:title",
			content: title
		}
	});
	tags.push({
		tag: "meta",
		attrs: {
			property: "og:type",
			content: "website"
		}
	});
	if (meta.description) tags.push({
		tag: "meta",
		attrs: {
			property: "og:description",
			content: meta.description
		}
	});
	if (url) tags.push({
		tag: "meta",
		attrs: {
			property: "og:url",
			content: url
		}
	});
	if (meta.image) tags.push({
		tag: "meta",
		attrs: {
			property: "og:image",
			content: meta.image
		}
	});
	if (meta.image && meta.imageSize) {
		tags.push({
			tag: "meta",
			attrs: {
				property: "og:image:width",
				content: String(meta.imageSize[0])
			}
		});
		tags.push({
			tag: "meta",
			attrs: {
				property: "og:image:height",
				content: String(meta.imageSize[1])
			}
		});
	}
	if (meta.image && meta.imageAlt) tags.push({
		tag: "meta",
		attrs: {
			property: "og:image:alt",
			content: meta.imageAlt
		}
	});
	if (siteName) tags.push({
		tag: "meta",
		attrs: {
			property: "og:site_name",
			content: siteName
		}
	});
	tags.push({
		tag: "meta",
		attrs: {
			name: "twitter:card",
			content: meta.image ? "summary_large_image" : "summary"
		}
	});
	if (meta.noindex) tags.push({
		tag: "meta",
		attrs: {
			name: "robots",
			content: "noindex, nofollow"
		}
	});
	if (meta.jsonLd) tags.push({
		tag: "jsonld",
		text: JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c")
	});
	return tags;
}
// src/features/about/story.ts
var ABOUT_LEAD = "Beats, grabación, mezcla y master con un solo nivel: el de los temas que suenan. Si llegas a MPR es porque quieres que lo tuyo reviente, y para eso estamos.";
// src/edge/pageMeta.ts
/** Rutas privadas o de flujo: nunca se indexan. */
var PRIVATE = [
	"/admin",
	"/cuenta",
	"/carrito",
	"/compra",
	"/entrar",
	"/registro",
	"/recuperar-contrasena",
	"/restablecer-contrasena",
	"/verificar-email"
];
var STATIC = {
	"/": homeMeta,
	"/beats": catalogMeta,
	"/licencias": licensesMeta,
	"/sobre-nosotros": () => aboutMeta(ABOUT_LEAD),
	"/contacto": contactMeta
};
var notFound = () => ({
	title: "Página no encontrada",
	noindex: true
});
async function resolvePage(pathname, fetchJson, siteUrl) {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
	const settingsRes = await fetchJson("/api/v1/site/settings");
	if (settingsRes.status !== 200) throw new Error(`settings ${settingsRes.status}`);
	const { settings, shareImageUrl } = settingsRes.body;
	const siteName = settings.producerName;
	const withSiteImage = (meta) => meta.image || meta.noindex || !shareImageUrl ? meta : {
		...meta,
		image: shareImageUrl,
		imageSize: SHARE_IMAGE_SIZE,
		imageAlt: `${siteName} · ${homeMeta(settings).title}`
	};
	const done = (meta, status = 200) => ({
		status,
		tags: headTags(withSiteImage(meta), siteName, siteUrl)
	});
	const staticMeta = STATIC[path];
	if (staticMeta) return done(staticMeta(settings));
	if (PRIVATE.some((p) => path === p || path.startsWith(`${p}/`))) return done({
		title: siteName,
		noindex: true
	});
	const category = Object.keys(SERVICE_PATHS).find((c) => SERVICE_PATHS[c] === path);
	if (category) {
		const res = await fetchJson(`/api/v1/services?category=${category}`);
		if (res.status !== 200) throw new Error(`services ${res.status}`);
		return done(servicesMeta(category, settings, res.body.items, siteUrl));
	}
	if (path === "/productos") {
		const res = await fetchJson("/api/v1/products");
		if (res.status !== 200) throw new Error(`products ${res.status}`);
		return done(productsMeta(settings, res.body.items, siteUrl));
	}
	const product = /^\/productos\/([^/]+)$/.exec(path);
	if (product) {
		const res = await fetchJson(`/api/v1/products/${encodeURIComponent(decodeURIComponent(product[1]))}`);
		if (res.status === 404) return done(notFound(), 404);
		if (res.status !== 200) throw new Error(`product ${res.status}`);
		return done(productMeta(res.body.product, siteName, siteUrl));
	}
	const beat = /^\/beats\/([^/]+)$/.exec(path);
	if (beat) {
		const res = await fetchJson(`/api/v1/catalog/beats/${encodeURIComponent(decodeURIComponent(beat[1]))}`);
		if (res.status === 404) return done(notFound(), 404);
		if (res.status !== 200) throw new Error(`beat ${res.status}`);
		return done(beatMeta(res.body.beat, siteName, siteUrl));
	}
	return done(notFound(), 404);
}
var esc = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var attrs = (a) => Object.entries(a).map(([k, v]) => ` ${k}="${esc(v)}"`).join("");
function serializeTags(tags) {
	return tags.map((t) => {
		switch (t.tag) {
			case "title": return `<title data-head="edge">${esc(t.text)}</title>`;
			case "meta": return `<meta data-head="edge"${attrs(t.attrs)} />`;
			case "link": return `<link data-head="edge"${attrs(t.attrs)} />`;
			case "jsonld": return `<script data-head="edge" type="application/ld+json">${t.text}<\/script>`;
		}
	}).join("\n    ");
}
/** Sustituye los metadatos por defecto del index.html (`data-head="static"`) por los de la ruta. */
function injectHead(html, tags) {
	return html.replace(/<title data-head="static">[\s\S]*?<\/title>\s*/, "").replace(/<meta data-head="static"[^>]*>\s*/g, "").replace("</head>", `  ${serializeTags(tags)}\n  </head>`);
}
// src/edge/securityHeaders.ts
/**
* Cabeceras de seguridad de las páginas HTML (docs/06). Las aplica el middleware de Vercel en producción y
* `vite preview` en los E2E, así las pruebas comprueban que la CSP no rompe nada. Se configuran con las mismas
* variables que el build: VITE_API_URL, VITE_ASSETS_URL y VITE_UPLOAD_ORIGINS.
* - connect-src: la API (si está en otro origen) y los orígenes del almacenamiento (subidas directas del panel).
* - img-src / media-src: portadas y previews: VITE_ASSETS_URL (CDN, o la API si se sirven por /media) y los orígenes
*   del almacenamiento, a los que redirige /media con una URL firmada (ADR-0013).
* - frame-src blob:: la vista previa del contrato PDF se muestra desde una URL blob: en un iframe.
* - style-src 'unsafe-inline': estilos en línea de React (atributo style); los scripts sí son estrictos.
*/
function originOf(url) {
	try {
		return url ? new URL(url).origin : null;
	} catch {
		return null;
	}
}
function securityHeaders(env) {
	const api = originOf(env.VITE_API_URL);
	const assets = originOf(env.VITE_ASSETS_URL);
	const uploads = (env.VITE_UPLOAD_ORIGINS ?? "").split(/\s+/).map(originOf).filter(Boolean);
	const list = (...xs) => xs.filter(Boolean).join(" ");
	return {
		"Content-Security-Policy": [
			"default-src 'self'",
			"script-src 'self'",
			"style-src 'self' 'unsafe-inline'",
			`img-src ${list("'self'", "data:", assets, ...uploads)}`,
			`media-src ${list("'self'", assets, ...uploads)}`,
			"font-src 'self' data:",
			`connect-src ${list("'self'", api, ...uploads)}`,
			"frame-src blob:",
			"form-action 'self'",
			"frame-ancestors 'none'",
			"base-uri 'self'",
			"object-src 'none'"
		].join("; "),
		"X-Content-Type-Options": "nosniff",
		"X-Frame-Options": "DENY",
		"Referrer-Policy": "strict-origin-when-cross-origin",
		"Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
		"Cross-Origin-Opener-Policy": "same-origin"
	};
}
// src/edge/middleware.ts
/**
* Vercel Routing Middleware (ADR-0012). FUENTE: `npm run build:middleware` la empaqueta en `apps/web/middleware.js`, que
* es lo que despliega Vercel (un único archivo JavaScript sin imports: Vercel no tiene que compilar TypeScript).
* Para cada página HTML:
* 1. pide a la API los datos de la ruta e inyecta en el <head> título, descripción, canonical, Open Graph y JSON-LD
*    (buscadores y redes sociales no ejecutan JavaScript);
* 2. responde 404 en rutas y beats inexistentes;
* 3. añade las cabeceras de seguridad (CSP incluida).
* También sirve /sitemap.xml desde la API. Si la API no responde, se sirve la SPA tal cual: nunca rompe la web.
*
* Variables del proyecto en Vercel (las mismas del build): VITE_API_URL (absoluta), VITE_ASSETS_URL, VITE_UPLOAD_ORIGINS.
*/
var API_TIMEOUT_MS = 2500;
async function middleware(request) {
	const url = new URL(request.url);
	const api = originOf(process.env.VITE_API_URL);
	if (url.pathname === "/sitemap.xml") {
		if (!api) return new Response("Not found", { status: 404 });
		const r = await fetch(`${api}/sitemap.xml`, { signal: AbortSignal.timeout(API_TIMEOUT_MS) }).catch(() => null);
		if (!r) return new Response("Sitemap no disponible", {
			status: 502,
			headers: { "cache-control": "no-store" }
		});
		return new Response(r.body, {
			status: r.status,
			headers: {
				"content-type": "application/xml; charset=utf-8",
				"cache-control": "public, max-age=3600"
			}
		});
	}
	const index = await fetch(new URL("/index.html", url), { signal: AbortSignal.timeout(API_TIMEOUT_MS) }).catch(() => null);
	if (!index?.ok) return new Response(null, { headers: { "x-middleware-next": "1" } });
	let html = await index.text();
	let status = 200;
	if (api) {
		const fetchJson = async (path) => {
			const r = await fetch(`${api}${path}`, {
				headers: { accept: "application/json" },
				signal: AbortSignal.timeout(API_TIMEOUT_MS)
			});
			return {
				status: r.status,
				body: r.ok ? await r.json() : null
			};
		};
		try {
			const page = await resolvePage(url.pathname, fetchJson, url.origin);
			html = injectHead(html, page.tags);
			status = page.status;
		} catch {}
	}
	return new Response(html, {
		status,
		headers: {
			"content-type": "text/html; charset=utf-8",
			"cache-control": "no-cache",
			...securityHeaders(process.env)
		}
	});
}
export const config = {
  "matcher": [
    "/((?!assets/|.*\\.[A-Za-z0-9]+$).*)",
    "/sitemap.xml"
  ]
};
export { middleware as default };
