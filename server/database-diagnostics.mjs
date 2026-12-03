// Never include connection strings, credentials or raw provider errors in API responses.
export function databaseStartupMessage(error) {
  if (['EAI_AGAIN','ENOTFOUND'].includes(String(error?.code))) {
    return 'O endereço privado do PostgreSQL não foi resolvido (DNS). Na Discloud, confirme VLAN=true, o hostname exatamente como exibido no painel e que o app e o banco estejam no mesmo cluster. Se a rota pública retornar HTML para /healthz ou /api/*, o domínio também pode estar apontando para uma publicação estática ou proxy diferente deste servidor. O site tentará reconectar automaticamente.';
  }
  if (String(error?.code) === '53000' && /quota/i.test(String(error?.message))) {
    return 'O PostgreSQL da Neon está bloqueado por cota esgotada. O administrador precisa liberar a cota do projeto na Neon. O site tentará reconectar automaticamente.';
  }
  return 'Não foi possível conectar ou inicializar o PostgreSQL. Confira DATABASE_URL e a disponibilidade do banco no painel Discloud. O site tentará reconectar automaticamente.';
}
