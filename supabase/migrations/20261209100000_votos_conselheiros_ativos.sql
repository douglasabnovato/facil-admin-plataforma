-- 06 — A listagem conta os votos do conselho como a votação (#80)
-- A votar_contratacao decide só com os votos de conselheiros ativos: quem deixa o conselho perde o voto já dado.
-- A minhas_contratacoes contava todos os votos da tabela aprovacoes, e a tela podia mostrar "3 de 2 votos
-- necessários" numa contratação que seguia aguardando. Aqui os dois contadores da listagem usam a mesma junção
-- com membros (papel conselheiro, status ativo) da votar_contratacao. A regra de quem decide não muda.

/* Contratações do usuário (como contratante, conselheiro ou fornecedor). */
CREATE OR REPLACE FUNCTION public.minhas_contratacoes()
RETURNS TABLE (id UUID, lista_id UUID, titulo TEXT, condominio TEXT, fornecedor TEXT, valor_total NUMERIC, status TEXT,
               exige_conselho BOOLEAN, votos_sim INTEGER, votos_nao INTEGER, conselheiros INTEGER, meu_voto BOOLEAN,
               lado TEXT, pode_votar BOOLEAN, pode_gerir BOOLEAN, ja_avaliei BOOLEAN, created_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT ct.id, l.id, l.titulo::TEXT,
         CASE WHEN f.user_id = auth.uid() THEN c.bairro || ' · ' || c.cidade ELSE c.nome END::TEXT,
         COALESCE(f.nome_fantasia, f.razao_social)::TEXT, p.valor_total, ct.status::TEXT, ct.exige_conselho,
         (SELECT count(*)::INTEGER FROM aprovacoes a JOIN membros m ON m.user_id = a.user_id AND m.condominio_id = c.id
            AND m.papel = 'conselheiro' AND m.status = 'ativo' WHERE a.contratacao_id = ct.id AND a.aprova),
         (SELECT count(*)::INTEGER FROM aprovacoes a JOIN membros m ON m.user_id = a.user_id AND m.condominio_id = c.id
            AND m.papel = 'conselheiro' AND m.status = 'ativo' WHERE a.contratacao_id = ct.id AND NOT a.aprova),
         (SELECT count(*)::INTEGER FROM membros m WHERE m.condominio_id = c.id AND m.papel = 'conselheiro' AND m.status = 'ativo'),
         (SELECT a.aprova FROM aprovacoes a WHERE a.contratacao_id = ct.id AND a.user_id = auth.uid()),
         CASE WHEN f.user_id = auth.uid() THEN 'fornecedor' ELSE 'contratante' END,
         ct.status = 'aguardando_aprovacao' AND EXISTS (SELECT 1 FROM membros m WHERE m.condominio_id = c.id AND m.user_id = auth.uid()
           AND m.papel = 'conselheiro' AND m.status = 'ativo'),
         (l.escopo = 'unidade' AND l.criado_por = auth.uid()) OR (l.escopo = 'condominio' AND public.eh_gestor(c.id)),
         EXISTS (SELECT 1 FROM avaliacoes av WHERE av.contratacao_id = ct.id
           AND av.papel = CASE WHEN f.user_id = auth.uid() THEN 'fornecedor' ELSE 'contratante' END),
         ct.created_at
  FROM contratacoes ct JOIN listas l ON l.id = ct.lista_id JOIN condominios c ON c.id = l.condominio_id
  JOIN propostas p ON p.id = ct.proposta_id JOIN fornecedores f ON f.id = p.fornecedor_id
  WHERE f.user_id = auth.uid() OR public.pode_decidir_lista(l.id)
  ORDER BY (ct.status = 'aguardando_aprovacao') DESC, ct.created_at DESC;
$$;

-- Fim de 20261209100000_votos_conselheiros_ativos.sql
