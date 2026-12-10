-- Novos motivos de movimentação de estoque (rodar sozinho, antes do 0013: enum novo precisa de commit antes do uso).
alter type public.stock_reason add value if not exists 'PERDA';
alter type public.stock_reason add value if not exists 'CONSUMO';
alter type public.stock_reason add value if not exists 'AMOSTRA';
alter type public.stock_reason add value if not exists 'DEVOLUCAO_FORNECEDOR';
alter type public.stock_reason add value if not exists 'DEVOLUCAO_CLIENTE';
alter type public.stock_reason add value if not exists 'INVENTARIO';
