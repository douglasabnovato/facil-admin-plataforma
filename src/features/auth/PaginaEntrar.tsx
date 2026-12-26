/*
 * PaginaEntrar.tsx — moldura do /entrar, no bundle principal (#58).
 * O título e o subtítulo (o elemento do LCP) pintam na primeira renderização, sem esperar o chunk do
 * formulário, que traz o react-hook-form e o zod. Só o formulário (Entrar.tsx) vem sob demanda.
 */
import { lazy, Suspense } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Carregando } from "@/components/Comuns";
import { destinoSeguro } from "@/lib/destino";
import { useAuth } from "./contexto";
import { LayoutAuth } from "./LayoutAuth";

const FormEntrar = lazy(() => import("./Entrar"));

/* Página de login: moldura imediata e formulário sob demanda. */
export default function PaginaEntrar() {
  const { usuario } = useAuth();
  const local = useLocation();
  if (usuario) return <Navigate to={destinoSeguro((local.state as { de?: unknown } | null)?.de)} replace />;

  return (
    <LayoutAuth
      titulo="Entrar"
      subtitulo="O condomínio publica o que precisa, recebe propostas de fornecedores e compara antes de escolher."
      rodape={<>Ainda não tem conta? <Link to="/cadastro" className="font-medium text-primary underline-offset-4 hover:underline">Cadastre-se</Link></>}
    >
      {/* Mesma altura do formulário, para o rodapé não pular quando ele chega. */}
      <Suspense fallback={<div className="min-h-[272px]"><Carregando texto="Carregando o formulário…" /></div>}>
        <FormEntrar />
      </Suspense>
    </LayoutAuth>
  );
}

/* Fim de PaginaEntrar.tsx */
