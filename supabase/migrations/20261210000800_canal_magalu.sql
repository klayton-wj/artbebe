-- Art Bebê — 0008: canal Magalu (valor de enum precisa de migration própria antes de ser usado)
alter type public.sales_channel add value if not exists 'MAGALU';
