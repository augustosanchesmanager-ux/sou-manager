/**
 * [SMG][LIB] changelog — fonte única da versão do app e das novidades
 *
 * Usado por Layout (auto-open no login) e Sidebar (gatilho manual no rodapé).
 * Persistência em localStorage (mesmo padrão do tema): chave única por
 * navegador, última versão visualizada. Sem backend nesta frente.
 */

export const CHANGELOG_VERSION = '1.10.0';
export const CHANGELOG_STORAGE_KEY = 'smg_last_seen_changelog';

export interface ChangelogItem {
  title: string;
  description: string;
}

/** Itens reais da versão, derivados do histórico do repositório. Badge usa o length. */
export const CHANGELOG_ITEMS: ChangelogItem[] = [
  {
    title: 'Central de Automações e Caixa de Entrada do WhatsApp',
    description:
      'Conecte o WhatsApp da sua barbearia e acompanhe as conversas com seus clientes direto no sistema, em uma caixa de entrada organizada para a recepção.',
  },
  {
    title: 'Assistente Virtual de WhatsApp (Ativação em Breve)',
    description:
      'O assistente virtual de WhatsApp da sua barbearia já está pronto e pode ser configurado com o nome e o jeito de falar que você escolher. Ele segue desligado por padrão e será ativado em breve com acompanhamento da nossa equipe.',
  },
  {
    title: 'Agendamento, Promoções e Clube Mais Redondos',
    description:
      'Corrigimos datas de promoções e do Club dos Chefes para evitar desvios de um dia, deixamos mais clara a liberação de créditos após o pagamento e refinamos o agendamento online e a fila de espera.',
  },
  {
    title: 'Financeiro e Contas a Receber Mais Consistentes',
    description:
      'Alinhamos os indicadores de cobranças vencidas do Clube e deixamos mais clara a visão entre o que já entrou no caixa e o que está pendente de recebimento.',
  },
  {
    title: 'Convite de Equipe, Folgas e Fechamentos',
    description:
      'Agora ficou mais simples copiar e compartilhar o link de convite com novos profissionais, além de gerenciar folgas, férias, feriados e fechamentos da barbearia com mais clareza.',
  },
  {
    title: 'Mais Segurança e Estabilidade no Dia a Dia',
    description:
      'Reforçamos a proteção dos dados da sua barbearia e a estabilidade do sistema para manter sua agenda, suas comandas e seu caixa rodando com tranquilidade.',
  },
  {
    title: 'Em Breve no WhatsApp',
    description:
      'Nas próximas atualizações, o assistente virtual vai ganhar agendamento direto pelo chat, aviso automático da fila de espera quando surgir vaga e lembretes automáticos para seus clientes.',
  },
];

/** true quando a versão atual ainda não foi vista neste navegador. */
export function hasUnseenChangelog(): boolean {
  try {
    return localStorage.getItem(CHANGELOG_STORAGE_KEY) !== CHANGELOG_VERSION;
  } catch {
    return true;
  }
}

/** Marca a versão atual como vista. Retorna false se o storage estiver indisponível. */
export function markChangelogSeen(): boolean {
  try {
    localStorage.setItem(CHANGELOG_STORAGE_KEY, CHANGELOG_VERSION);
    return true;
  } catch {
    return false;
  }
}
