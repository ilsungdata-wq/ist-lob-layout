ALTER TABLE public.st_erp_daily_prices DROP CONSTRAINT st_erp_daily_prices_net_price_check;
ALTER TABLE public.st_erp_daily_prices ADD CONSTRAINT st_erp_daily_prices_net_price_check CHECK (net_price >= 0);
COMMENT ON COLUMN public.st_erp_daily_prices.net_price IS 'ERP raw net price: explicit zero is retained in the below-1000 Plan band; null and negative values are invalid. Mass starts at the first price above 1000.';
