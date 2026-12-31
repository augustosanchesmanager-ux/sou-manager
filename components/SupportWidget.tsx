import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { generateSupportResponse } from '../services/geminiService';
import { isManagerAccessRole, isWhatsAppInboxAccessRole, useAuth } from '../context/AuthContext';
import { useFeatureFlags } from '../src/hooks/useFeatureFlags';

interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
}

const BARBER_QUICK_REPLIES = [
    'Como cadastrar um cliente?',
    'Como fechar o caixa?',
    'Como agendar um horário?',
    'Como adicionar um profissional?',
    'Como gerar relatórios?',
];

const ESTETICA_QUICK_REPLIES = [
    'Agenda de hoje',
    'Atendimentos abertos',
    'Procedimentos',
    'Clientes para retorno',
    'Movimento financeiro',
];

const BARBER_FAST_ACTIONS = [
    { label: '📋 Fechar Comandas', path: '/comandas', icon: 'receipt_long', managerOnly: false },
    { label: '👑 Clube dos Chefes', path: '/chef-club-plans', icon: 'workspace_premium', managerOnly: true },
];

const ESTETICA_FAST_ACTIONS = [
    { label: 'Agenda de hoje', path: '/schedule', icon: 'calendar_month', managerOnly: false },
    { label: 'Atendimentos abertos', path: '/comandas', icon: 'receipt', managerOnly: false },
    { label: 'Procedimentos', path: '/services', icon: 'spa', managerOnly: false },
];

const SupportWidget: React.FC<{ avoidBottomNav?: boolean }> = ({ avoidBottomNav = false }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { appSlug, accessRole } = useAuth();
    const { can } = useFeatureFlags();
    const isManager = isManagerAccessRole(accessRole);
    const canAccessWhatsApp = isWhatsAppInboxAccessRole(accessRole) && can('whatsapp');
    const isOnWhatsAppInbox = location.pathname.startsWith('/whatsapp-inbox');
    const isOnSchedulePage = location.pathname === '/schedule';
    const isOnPublicOrAuthRoute =
        location.pathname === '/' ||
        location.pathname.startsWith('/login') ||
        location.pathname.startsWith('/register') ||
        location.pathname.startsWith('/support');
    const isEsteticaApp = appSlug === 'estetica';
    const assistantProductName = isEsteticaApp ? 'Sou.Manager | Estética' : 'Sou.Manager | Barber';
    const assistantTitle = `Assistente SMG | ${assistantProductName}`;
    const quickReplies = isEsteticaApp ? ESTETICA_QUICK_REPLIES : BARBER_QUICK_REPLIES;
    const rawFastActions = isEsteticaApp ? ESTETICA_FAST_ACTIONS : BARBER_FAST_ACTIONS;
    const fastActions = [
        ...rawFastActions.filter((action) => !action.managerOnly || isManager),
        ...(canAccessWhatsApp
            ? [{ label: 'WhatsApp', path: '/whatsapp-inbox', icon: 'chat', managerOnly: false }]
            : []),
    ];
    const initialMessage = `👋 Olá! Sou o assistente do **SMG | ${assistantProductName}**. Como posso te ajudar hoje?\n\nEscolha uma das opções rápidas abaixo ou digite sua dúvida.`;
    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState<Message[]>([
        {
            id: '1',
            role: 'assistant',
            content: initialMessage,
            timestamp: new Date(),
        },
    ]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages, isTyping]);

    useEffect(() => {
        setMessages((current) => {
            if (current.length !== 1 || current[0]?.id !== '1') {
                return current;
            }

            return [{ ...current[0], content: initialMessage }];
        });
    }, [initialMessage]);

    const sendMessage = async (text: string) => {
        if (!text.trim()) return;

        const userMessage: Message = {
            id: Date.now().toString(),
            role: 'user',
            content: text.trim(),
            timestamp: new Date(),
        };

        setMessages(prev => [...prev, userMessage]);
        setInput('');
        setIsTyping(true);

        const aiResponse = await generateSupportResponse(text, appSlug);

        const botReply: Message = {
            id: (Date.now() + 1).toString(),
            role: 'assistant',
            content: aiResponse,
            timestamp: new Date(),
        };
        setMessages(prev => [...prev, botReply]);
        setIsTyping(false);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        sendMessage(input);
    };

    // Render markdown-like bold
    const renderContent = (text: string) => {
        return text.split('\n').map((line, i) => {
            const parts = line.split(/(\*\*[^*]+\*\*)/g);
            return (
                <span key={i}>
                    {i > 0 && <br />}
                    {parts.map((part, j) => {
                        if (part.startsWith('**') && part.endsWith('**')) {
                            return <strong key={j} className="font-bold text-white">{part.slice(2, -2)}</strong>;
                        }
                        return <span key={j}>{part}</span>;
                    })}
                </span>
            );
        });
    };

    if (!isOnPublicOrAuthRoute) {
        return null;
    }

    return (
        <>
            {/* Atalho Flutuante de WhatsApp integrado ao menu flutuante existente */}
            {canAccessWhatsApp && !isOnWhatsAppInbox && (
                <button
                    type="button"
                    onClick={() => {
                        setIsOpen(false);
                        navigate('/whatsapp-inbox');
                    }}
                    aria-label="Abrir WhatsApp"
                    title="Abrir Inbox WhatsApp"
                    className={`fixed right-4 sm:right-6 z-50 size-12 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white shadow-xl shadow-emerald-500/30 border border-emerald-400/50 items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer ${
                        isOnSchedulePage ? 'hidden xl:flex' : 'flex'
                    } ${avoidBottomNav ? 'bottom-[164px] sm:bottom-[92px]' : 'bottom-[84px] sm:bottom-[92px]'}`}
                >
                    <MessageCircle className="h-5 w-5" />
                </button>
            )}

            {/* Floating Button */}
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={`fixed right-4 sm:right-6 z-50 size-14 rounded-full flex items-center justify-center shadow-2xl transition-all duration-300 hover:scale-110 active:scale-95 ${avoidBottomNav ? 'bottom-24 sm:bottom-6' : 'bottom-4 sm:bottom-6'} ${isOpen
                    ? 'bg-slate-700 hover:bg-slate-600 rotate-0'
                    : 'bg-primary hover:bg-primary-light shadow-primary/40'
                    }`}
            >
                <span className="material-symbols-outlined text-white text-2xl transition-transform duration-300">
                    {isOpen ? 'close' : 'support_agent'}
                </span>
                {!isOpen && (
                    <span className="absolute -top-1 -right-1 size-4 rounded-full bg-green-500 border-2 border-[#12100E] animate-pulse" />
                )}
            </button>

            {/* Chat Panel */}
            <div className={`fixed inset-x-3 sm:inset-x-auto sm:right-6 z-50 w-auto sm:w-[380px] max-h-[520px] rounded-2xl overflow-hidden flex flex-col shadow-2xl shadow-black/40 border border-[#2E2720] transition-all duration-300 origin-bottom-right ${avoidBottomNav ? 'bottom-40 sm:bottom-24' : 'bottom-20 sm:bottom-24'} ${isOpen ? 'scale-100 opacity-100 pointer-events-auto' : 'scale-90 opacity-0 pointer-events-none'
                }`}>
                {/* Header */}
                <div className="bg-slate-900 px-5 py-4 flex items-center gap-3 border-b border-slate-800">
                    <div className="size-10 rounded-full bg-primary/20 flex items-center justify-center">
                        <span className="material-symbols-outlined text-primary text-xl">smart_toy</span>
                    </div>
                    <div className="flex-1">
                        <p className="text-white text-sm font-bold">{assistantTitle}</p>
                        <p className="text-green-400 text-[10px] font-medium flex items-center gap-1">
                            <span className="size-1.5 rounded-full bg-green-400 inline-block" />
                            Online agora
                        </p>
                    </div>
                    <button onClick={() => setIsOpen(false)} className="text-slate-400 hover:text-white transition-colors">
                        <span className="material-symbols-outlined text-lg">remove</span>
                    </button>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto bg-[#12100E] px-4 py-4 space-y-3 custom-scrollbar" style={{ maxHeight: '320px' }}>
                    {messages.map(msg => (
                        <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${msg.role === 'user'
                                ? 'bg-primary text-night rounded-br-md'
                                : 'bg-[#1C1814] text-slate-300 border border-[#2E2720] rounded-bl-md'
                                }`}>
                                {renderContent(msg.content)}
                            </div>
                        </div>
                    ))}

                    {isTyping && (
                        <div className="flex justify-start">
                            <div className="bg-[#1C1814] border border-[#2E2720] px-4 py-3 rounded-2xl rounded-bl-md flex items-center gap-1">
                                <span className="size-2 rounded-full bg-slate-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                                <span className="size-2 rounded-full bg-slate-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                                <span className="size-2 rounded-full bg-slate-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>

                {/* Fast Actions - Atalhos Rápidos */}
                <div className="bg-[#12100E] px-4 pt-3 pb-1">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-2 font-bold">Acesso Rápido</p>
                    <div className="flex flex-wrap gap-2">
                        {fastActions.map(action => (
                            <button
                                key={action.path}
                                onClick={() => {
                                    navigate(action.path);
                                    setIsOpen(false);
                                }}
                                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-primary/10 border border-primary/30 text-primary text-xs font-bold hover:bg-primary/20 transition-colors"
                            >
                                <span className="material-symbols-outlined text-sm">{action.icon}</span>
                                {action.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Quick Replies */}
                {messages.length <= 2 && (
                    <div className="bg-[#12100E] px-4 pb-2 flex flex-wrap gap-1.5">
                        {quickReplies.map(q => (
                            <button
                                key={q}
                                onClick={() => sendMessage(q)}
                                className="text-[11px] px-3 py-1.5 rounded-full border border-primary/30 text-primary bg-primary/5 hover:bg-primary/15 transition-colors"
                            >
                                {q}
                            </button>
                        ))}
                    </div>
                )}

                {/* Input */}
                <form onSubmit={handleSubmit} className="bg-slate-900 border-t border-slate-800 px-4 py-3 flex items-center gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        placeholder="Digite sua dúvida..."
                        className="flex-1 bg-slate-800 text-white text-sm px-4 py-2.5 rounded-xl border border-slate-700 focus:border-primary focus:outline-none placeholder:text-slate-500 transition-colors"
                    />
                    <button
                        type="submit"
                        disabled={!input.trim()}
                        className="size-10 rounded-xl bg-primary hover:bg-primary-light disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-all"
                    >
                        <span className="material-symbols-outlined text-white text-lg">send</span>
                    </button>
                </form>
            </div>
        </>
    );
};

export default SupportWidget;
