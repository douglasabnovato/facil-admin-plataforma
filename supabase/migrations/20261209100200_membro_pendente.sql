-- 08 — Aprovar e recusar só respondem pedido de entrada pendente (#94)
-- A gerenciar_membro aceitava aprovar e recusar num membro já ativo, por chamada direta à RPC: o recusar virava um
-- remover registrado como recusa, e o aprovar repetia a notificação de entrada. A tela só oferece as 2 ações ao pendente.
-- Impacto baixo, sem ganho de poder: só o gestor chega lá. A função é a mesma de 20260929100200_funcoes.sql, com a guarda nova.

CREATE OR REPLACE FUNCTION public.gerenciar_membro(p_condominio UUID, p_user UUID, p_acao TEXT, p_papel TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_nome TEXT;
BEGIN
  PERFORM public.exigir_login();
  IF NOT public.eh_gestor(p_condominio) THEN
    RAISE EXCEPTION 'Somente o síndico ou a administradora gerencia membros';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM membros WHERE condominio_id = p_condominio AND user_id = p_user) THEN
    RAISE EXCEPTION 'Membro não encontrado';
  END IF;
  -- Aprovar e recusar respondem só o pedido de entrada: para o membro ativo, a tela usa papel e remover (#94).
  IF p_acao IN ('aprovar', 'recusar') AND NOT EXISTS (SELECT 1 FROM membros WHERE condominio_id = p_condominio AND user_id = p_user AND status = 'pendente') THEN
    RAISE EXCEPTION 'Este pedido de entrada já foi respondido';
  END IF;
  IF p_papel IS NOT NULL AND p_papel NOT IN ('sindico', 'conselheiro', 'condomino') THEN
    RAISE EXCEPTION 'Papel inválido';
  END IF;
  -- O condomínio sem administradora precisa manter ao menos um síndico ativo.
  IF (p_acao IN ('recusar', 'remover') OR (p_acao = 'papel' AND p_papel <> 'sindico'))
     AND EXISTS (SELECT 1 FROM membros WHERE condominio_id = p_condominio AND user_id = p_user AND papel = 'sindico' AND status = 'ativo')
     AND (SELECT count(*) FROM membros WHERE condominio_id = p_condominio AND papel = 'sindico' AND status = 'ativo') = 1
     AND (SELECT administradora_id FROM condominios WHERE id = p_condominio) IS NULL THEN
    RAISE EXCEPTION 'O condomínio precisa de ao menos um síndico. Promova outra pessoa antes.';
  END IF;

  SELECT nome INTO v_nome FROM condominios WHERE id = p_condominio;
  IF p_acao = 'aprovar' THEN
    UPDATE membros SET status = 'ativo', papel = COALESCE(p_papel, papel) WHERE condominio_id = p_condominio AND user_id = p_user;
    PERFORM public.notificar(p_user, 'membro_aprovado', 'Sua entrada em ' || v_nome || ' foi aprovada', '/condominios/' || p_condominio);
  ELSIF p_acao = 'recusar' THEN
    UPDATE membros SET status = 'recusado' WHERE condominio_id = p_condominio AND user_id = p_user;
  ELSIF p_acao = 'papel' THEN
    UPDATE membros SET papel = p_papel WHERE condominio_id = p_condominio AND user_id = p_user AND status = 'ativo';
  ELSIF p_acao = 'remover' THEN
    DELETE FROM membros WHERE condominio_id = p_condominio AND user_id = p_user;
  ELSE
    RAISE EXCEPTION 'Ação inválida';
  END IF;
END;
$$;

-- Fim de 20261209100200_membro_pendente.sql
