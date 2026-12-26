-- 07 — O "hoje" das regras de prazo e validade é o de Brasília (#77)
-- O current_date segue o fuso da sessão, que no Supabase costuma ser UTC. A tela compara com a data local do
-- navegador. Das 21h à meia-noite de Brasília, o banco já está no dia seguinte e recusava o que a tela mostrava
-- como aberto. Cada função que compara com current_date passa a rodar em America/Sao_Paulo. Os instantes gravados
-- (timestamptz, como now()) não mudam com o fuso. Mudar o fuso do projeto no Supabase continua sendo configuração
-- do responsável; aqui a regra fica igual em qualquer fuso de sessão.

ALTER FUNCTION public.atende_item(UUID, UUID) SET timezone TO 'America/Sao_Paulo';
ALTER FUNCTION public.comparativo_liberado(UUID) SET timezone TO 'America/Sao_Paulo';
ALTER FUNCTION public.salvar_lista(JSONB) SET timezone TO 'America/Sao_Paulo';
ALTER FUNCTION public.publicar_lista(UUID) SET timezone TO 'America/Sao_Paulo';
ALTER FUNCTION public.enviar_proposta(JSONB) SET timezone TO 'America/Sao_Paulo';
ALTER FUNCTION public.escolher_proposta(UUID) SET timezone TO 'America/Sao_Paulo';
ALTER FUNCTION public.expirar() SET timezone TO 'America/Sao_Paulo';

-- Fim de 20261209100100_fuso_brasilia.sql
