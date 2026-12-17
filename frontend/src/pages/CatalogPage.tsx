import { ArrowUpRight, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { ProductModal } from '../components/ProductModal';
import { Product } from '../types';
import { formatINR } from '../utils/currency';

interface CatalogResponse {
  products: Product[];
  categories: string[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function CatalogPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [loading, setLoading] = useState(true);
  const [cacheHeader, setCacheHeader] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedCategory !== 'All') params.set('category', selectedCategory);
      if (debouncedSearch) params.set('search', debouncedSearch);
      params.set('sort', sort);
      const res = await apiRequest<CatalogResponse>(`/products?${params.toString()}`);
      setProducts(res.data.products);
      setCategories(res.data.categories);
      setCacheHeader(res.meta.cacheStatus);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, debouncedSearch, sort]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Editorial Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-[#E2DDD5] bg-[#141413] px-6 py-12 text-[#FAF8F5] sm:px-12 sm:py-16">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#C85A32]/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#2D6A4F]/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-medium tracking-wider text-stone-300">
            <Sparkles className="h-3.5 w-3.5 text-[#C85A32]" />
            <span>MONGODB ATOMIC INVENTORY · IDEMPOTENT CHECKOUT ENGINE</span>
          </div>
          <h1 className="font-serif-display mt-5 text-4xl leading-[1.05] tracking-tight sm:text-6xl">
            Curated Objects &amp; <span className="italic text-[#E8845C]">Architectural</span> Apparel
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-stone-300 sm:text-base">
            Small-batch essentials engineered with real-time variant reservation, strict order
            state transitions, and asynchronous webhook reconciliation.
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="mt-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {['All', ...categories].map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white'
                    : 'border border-[#E2DDD5] bg-white text-[#66625B] hover:border-[#141413] hover:text-[#141413]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {cacheHeader && (
            <span className="font-mono-tech hidden sm:inline-block rounded-md border border-[#E2DDD5] bg-white px-2 py-1 text-[10px] text-[#66625B]">
              CACHE: {cacheHeader}
            </span>
          )}
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#66625B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, name, category..."
              className="w-full rounded-xl border border-[#E2DDD5] bg-white py-2 pl-9 pr-3 text-xs text-[#141413] placeholder-[#66625B] focus:border-[#141413] focus:outline-none"
            />
          </div>

          <div className="relative inline-flex items-center">
            <SlidersHorizontal className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#66625B]" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-xl border border-[#E2DDD5] bg-white py-2 pl-8 pr-4 text-xs font-medium text-[#141413] focus:border-[#141413] focus:outline-none"
            >
              <option value="newest">Newest Arrivals</option>
              <option value="popular">Most Popular</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>
      </section>

      {/* Product Grid */}
      {loading ? (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-96 animate-pulse rounded-2xl border border-[#E2DDD5] bg-[#EFECE6]"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-[#E2DDD5] bg-white p-12 text-center">
          <p className="font-serif-display text-2xl">No products match your filter</p>
          <p className="mt-1 text-xs text-[#66625B]">
            Try clearing your search term or switching categories.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => {
            const totalStock = product.variants.reduce((sum, v) => sum + v.stock, 0);
            const discountedPrice =
              product.discountPercent > 0
                ? Math.round(product.price * (1 - product.discountPercent / 100) * 100) / 100
                : product.price;

            const uniqueColors = Array.from(
              new Map(product.variants.map((v) => [v.color, v.colorHex || '#141413'])).entries()
            );

            return (
              <article
                key={product._id}
                onClick={() => setActiveProduct(product)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E2DDD5] bg-white transition-all hover:-translate-y-0.5 hover:border-[#141413]/40 hover:shadow-lg cursor-pointer"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-[#EFECE6]">
                  <img
                    src={
                      product.images[0] ||
                      'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=900&q=80'
                    }
                    alt={product.name}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />

                  <div className="absolute left-3 top-3 flex gap-1.5">
                    {product.discountPercent > 0 && (
                      <span className="font-mono-tech rounded-full bg-[#C85A32] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                        -{product.discountPercent}%
                      </span>
                    )}
                    {totalStock <= 5 && totalStock > 0 && (
                      <span className="font-mono-tech rounded-full bg-amber-100/95 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                        {totalStock} LEFT
                      </span>
                    )}
                    {totalStock === 0 && (
                      <span className="font-mono-tech rounded-full bg-stone-900/90 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                        SOLD OUT
                      </span>
                    )}
                  </div>

                  <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#141413] opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono-tech uppercase tracking-wider text-[#C85A32]">
                        {product.category}
                      </span>
                      <span className="font-mono-tech text-[#66625B]">
                        {product.variants.length} variants
                      </span>
                    </div>

                    <h3 className="font-serif-display mt-1.5 text-2xl leading-snug text-[#141413]">
                      {product.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#66625B]">
                      {product.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#E2DDD5]/70 pt-3.5">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-tech text-base font-semibold text-[#141413]">
                        {formatINR(discountedPrice)}
                      </span>
                      {product.discountPercent > 0 && (
                        <span className="font-mono-tech text-xs text-[#66625B] line-through">
                          {formatINR(product.price)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {uniqueColors.slice(0, 4).map(([colorName, hex]) => (
                        <span
                          key={colorName}
                          title={colorName}
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {activeProduct && (
        <ProductModal product={activeProduct} onClose={() => setActiveProduct(null)} />
      )}
    </div>
  );
}
