/*
 * 55-gallery.js — DreamSkin.cc 皮肤市场（「皮肤市场」页签的内容，面板内嵌组件）。
 * 职责：createGallerySection(d)（d = { react, t }）返回
 *   GallerySection({ active, importedList, activeTheme, onImported, onPickExisting })：
 *   吸顶工具栏（第二级，停在页签栏之下）+ 列表（分页/排序/搜索）+ 缩略图网格 + 已导入/使用中角标
 *   + 点击一键导入或免下载直接切换已安装同版本皮肤。
 *   挂载与加载：面板始终挂载本组件（切走只是隐藏），所以已翻到的卡片不丢；首次被激活才发
 *   第一个请求，切走再切回、筛选没变就不重新加载。
 *   滚动交互（2026-12-18）：滚到列表尾部自动取下一页（按钮兜底）；首屏失败清空并给「重试」；
 *   改排序 / 搜索时立刻回到列表顶部（新结果从头看，也不触发多余的自动加载）。
 * 不引用：engine/form（导入结果经回调上抛）、ZIP 解析（Host 侧完成）、全局 DOM（滚动容器与
 *   IntersectionObserver 都在 effect 里现取，取不到就退化为无此行为）。
 */
function createGallerySection(d) {
	const react = d.react;
	const el = react.createElement;
	const PAGE = 24;
	/** "default" = 不传 sort（站方默认推荐；上游显式 recommended 会 400）。 */
	const SORTS = ["default", "recent", "popular", "featured"];
	/** 哨兵提前量：距面板视口底部还有这么远就开始取下一页。 */
	const SENTINEL_MARGIN = "0px 0px 320px";

	function GallerySection({ active, importedList = [], activeTheme = "off", onImported, onPickExisting }) {
		const [items, setItems] = react.useState([]);
		const [total, setTotal] = react.useState(0);
		const [loading, setLoading] = react.useState(false);
		const [importing, setImporting] = react.useState(null);
		const [error, setError] = react.useState(null);
		const [sort, setSort] = react.useState("default");
		const [query, setQuery] = react.useState("");
		const [draft, setDraft] = react.useState("");

		/** 拉取一页（reset=true 从头；false 追加）。请求序号（ref 持有）防乱序回写。 */
		const seqRef = react.useRef(0);
		/** 本区块根节点：改筛选后把面板滚回顶部。 */
		const rootRef = react.useRef(null);
		/** 列表尾部哨兵：滚到附近即取下一页。 */
		const sentinelRef = react.useRef(null);
		/** 请求进行中的同步镜像——IntersectionObserver 的回调闭包读不到最新的 state。 */
		const busyRef = react.useRef(false);
		/** 已为其加载过首屏的筛选条件（sort + query）：切走再切回时据此判断要不要重新加载。 */
		const loadedKeyRef = react.useRef(null);

		/** 改筛选时立刻回到顶部（不是加载完再平滑滚回）：旧列表还在、用户停在深处时，新结果
		 *  一到列表就缩短，视口会被挤到底部而触发一次多余的自动加载。 */
		const backToTopNow = () => {
			const panel = rootRef.current?.closest?.(".dsb_panel");
			if (panel) panel.scrollTop = 0;
		};

		const load = async (reset) => {
			const offset = reset ? 0 : items.length;
			const my = ++seqRef.current;
			setLoading(true);
			busyRef.current = true;
			setError(null);
			try {
				const body = await apiJson(`api/dsh-dream-skin-gallery/gallery?offset=${offset}&limit=${PAGE}${sort === "default" ? "" : `&sort=${encodeURIComponent(sort)}`}&q=${encodeURIComponent(query)}`);
				if (my !== seqRef.current) return;
				const fresh = Array.isArray(body.items) ? body.items : [];
				setItems(reset ? fresh : [...items, ...fresh]);
				setTotal(Number(body.total) || 0);
			} catch (e) {
				if (my === seqRef.current) setError(String(e?.message ?? e));
				// 失败语义：首屏（首次进入 / 改筛选 / 搜索）失败 → 清空，进入「错误 + 重试」态——
				// 旧结果是另一个筛选条件下的，留着会误导；追加下一页失败 → 保留已加载的，
				// 「加载更多」按钮本身就是重试。
				if (my === seqRef.current && reset) {
					setItems([]);
					setTotal(0);
				}
			} finally {
				if (my === seqRef.current) {
					busyRef.current = false;
					setLoading(false);
				}
			}
		};
		/** 首次被激活、或筛选条件变了，才加载首屏。 */
		react.useEffect(() => {
			if (!active) return;
			const key = `${sort}\u0000${query}`;
			if (loadedKeyRef.current === key) return;
			loadedKeyRef.current = key;
			backToTopNow();
			void load(true);
		}, [active, sort, query]);

		/** 滚到列表尾部自动取下一页。没有 IntersectionObserver（或拿不到哨兵 / 滚动容器）时
		 * 直接不装，剩下「加载更多」按钮兜底。出错后不自动重试——留给用户点。 */
		react.useEffect(() => {
			const sentinel = sentinelRef.current;
			if (!active || !sentinel || typeof IntersectionObserver !== "function") return;
			const observer = new IntersectionObserver(
				(entries) => {
					if (!entries.some((entry) => entry.isIntersecting)) return;
					if (busyRef.current || error !== null) return;
					void load(false);
				},
				{ root: sentinel.closest(".dsb_panel") || null, rootMargin: SENTINEL_MARGIN },
			);
			observer.observe(sentinel);
			return () => observer.disconnect();
		}, [active, items.length, total, loading, error]);

		const matchOf = (item) => {
			const exact = importedList.find((m) => m?.versionId && m.versionId === item.id) ?? null;
			const owned = exact ?? (item.themeId ? importedList.find((m) => m?.sourceId && m.sourceId === item.themeId) ?? null : null);
			return { exact, owned, isActive: Boolean(owned && activeTheme === owned.id) };
		};

		const importOne = async (item) => {
			if (importing !== null) return;
			const { exact } = matchOf(item);
			if (exact) {
				onPickExisting?.(exact);
				return;
			}
			setImporting(item.id);
			setError(null);
			try {
				const manifest = await apiJson("api/dsh-dream-skin-gallery/gallery-import", { method: "POST", body: JSON.stringify({ id: item.id }) });
				onImported(manifest);
			} catch (e) {
				setError(`${item.name}: ${String(e?.message ?? e)}`);
			} finally {
				setImporting(null);
			}
		};

		const controls = el(
			"div",
			{ className: "dsb_galleryControls", role: "group", "aria-label": d.t("panel.gallery") },
			el(
				"select",
				{ className: "dsb_themeSelect dsb_gallerySort", value: sort, onChange: (e) => setSort(e.target.value) },
				SORTS.map((s) => el("option", { key: s, value: s }, d.t(`panel.gallery.sort.${s}`))),
			),
			el(
				"form",
				{
					className: "dsb_gallerySearch",
					onSubmit: (e) => {
						e.preventDefault();
						setQuery(draft.trim());
					},
				},
				el("input", { type: "search", placeholder: d.t("panel.gallery.search"), value: draft, onChange: (e) => setDraft(e.target.value) }),
				el("button", { type: "submit", className: "dsb_importButton" }, d.t("panel.gallery.search")),
			),
			items.length > 0 && total > 0
				? el(
						"span",
						{ className: "dsb_cardHint dsb_galleryCount", "aria-live": "polite" },
						d.t("panel.gallery.progress").replace("{shown}", String(items.length)).replace("{total}", String(total)),
					)
				: null,
		);
		/** 点卡片即导入并应用——这条提示必须留在手边，是整个区块最重要的操作说明。 */
		const hint = el("div", { className: "dsb_cardHint dsb_galleryHint" }, d.t("panel.gallery.hint"));
		const cards = items.map((item) => {
			const { owned, isActive } = matchOf(item);
			const cls = ["dsb_gCard"];
			if (isActive) cls.push("dsb_gCardActive");
			if (importing === item.id) cls.push("dsb_busy");
			const badge = isActive
				? el("span", { className: "dsb_gBadge dsb_gBadgeActive" }, d.t("panel.gallery.active"))
				: owned
					? el("span", { className: "dsb_gBadge" }, d.t("panel.gallery.installed"))
					: null;
			return el(
				"button",
				{
					key: item.id,
					type: "button",
					className: cls.join(" "),
					disabled: importing !== null,
					title: `${item.name} · ${item.author ?? ""} · ${item.license ?? ""}`,
					onClick: () => void importOne(item),
				},
				el("img", { className: "dsb_gThumb", src: item.thumb, alt: "", loading: "lazy" }),
				badge,
				el("div", { className: "dsb_cardName" }, item.name),
				el(
					"div",
					{ className: "dsb_cardHint dsb_gMeta" },
					`${item.author ?? "?"} · ${item.license ?? ""}${item.downloads ? ` · ${item.downloads}${d.t("panel.gallery.downloads")}` : ""}`,
				),
				importing === item.id ? el("div", { className: "dsb_gBusy" }, d.t("panel.gallery.importing")) : null,
			);
		});
		/** 首屏就失败：一张卡片都没有，除了错误文案还必须有重试入口（上游偶发失败，
		 *  此前只能靠改排序触发重新加载）。 */
		const failedFirst = error !== null && items.length === 0;
		const hasMore = !loading && items.length > 0 && items.length < total;
		return el(
			"div",
			{ className: "dsb_gallery", ref: rootRef },
			controls,
			hint,
			error !== null ? el("div", { className: "dsb_importError" }, `${d.t("panel.gallery.fail")}: ${error}`) : null,
			failedFirst
				? el(
						"div",
						{ className: "dsb_galleryMore" },
						el("button", { type: "button", className: "dsb_importButton", onClick: () => void load(true) }, d.t("panel.gallery.retry")),
					)
				: null,
			el("div", { className: "dsb_panelGrid dsb_galleryGrid" }, cards),
			el(
				"div",
				{ className: "dsb_galleryMore" },
				loading ? el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.loading")) : null,
				!loading && cards.length === 0 && error === null ? el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.empty")) : null,
				hasMore ? el("button", { type: "button", className: "dsb_importButton", onClick: () => void load(false) }, d.t("panel.gallery.more")) : null,
				hasMore ? el("div", { className: "dsb_gallerySentinel", ref: sentinelRef, "aria-hidden": "true" }) : null,
			),
		);
	}

	return { GallerySection };
}
