import { expect, type Locator, type Page } from '@playwright/test';
import { BasePage } from './BasePage';

/**
 * Page Object for WhatsApp Realtime Inbox (`/whatsapp-inbox`)
 * and AI Agent Configuration (`/whatsapp-inbox/config`) — ADR-063.
 */
export class WhatsAppInboxPage extends BasePage {
  readonly inboxHeading: Locator;
  readonly configHeading: Locator;
  readonly inboxTabLink: Locator;
  readonly configTabLink: Locator;
  readonly pauseAiButton: Locator;
  readonly resumeAiButton: Locator;
  readonly composerTextarea: Locator;
  readonly sendButton: Locator;

  // Config form & dual quota meters
  readonly quotaSection: Locator;
  readonly quotaDailyValue: Locator;
  readonly quotaMonthlyValue: Locator;
  readonly quotaAlertBanner: Locator;
  readonly agentEnabledToggle: Locator;
  readonly agentNameInput: Locator;
  readonly agentHandoffInput: Locator;
  readonly agentInstructionsTextarea: Locator;
  readonly agentOutOfHoursToggle: Locator;
  readonly agentSaveButton: Locator;
  readonly agentConfigFeedback: Locator;

  constructor(page: Page) {
    super(page);
    this.inboxHeading = page.getByRole('heading', { name: 'Inbox WhatsApp' });
    this.configHeading = page.getByRole('heading', { name: 'Agente IA · WhatsApp' });
    this.inboxTabLink = page.getByTestId('whatsapp-tab-inbox');
    this.configTabLink = page.getByTestId('whatsapp-tab-config');
    this.pauseAiButton = page.getByRole('button', { name: 'Pausar IA' });
    this.resumeAiButton = page.getByRole('button', { name: 'Retomar IA' });
    this.composerTextarea = page.getByLabel('Mensagem para o cliente');
    this.sendButton = page.getByRole('button', { name: 'Enviar' });

    this.quotaSection = page.getByTestId('whatsapp-quota-meters-section');
    this.quotaDailyValue = page.getByTestId('quota-daily-value');
    this.quotaMonthlyValue = page.getByTestId('quota-monthly-value');
    this.quotaAlertBanner = page.getByTestId('quota-alert-banner');
    this.agentEnabledToggle = page.getByTestId('agent-enabled-toggle');
    this.agentNameInput = page.getByTestId('agent-name-input');
    this.agentHandoffInput = page.getByTestId('agent-handoff-input');
    this.agentInstructionsTextarea = page.getByTestId('agent-instructions-textarea');
    this.agentOutOfHoursToggle = page.getByTestId('agent-out-of-hours-toggle');
    this.agentSaveButton = page.getByTestId('agent-config-save-button');
    this.agentConfigFeedback = page.getByTestId('agent-config-feedback');
  }

  async gotoInbox(): Promise<void> {
    await this.page.goto('/#/whatsapp-inbox');
  }

  async gotoConfig(): Promise<void> {
    await this.page.goto('/#/whatsapp-inbox/config');
  }

  conversationItemByContact(contactName: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(contactName, 'i') }).first();
  }

  toneOption(tone: 'friendly' | 'professional' | 'casual'): Locator {
    return this.page.getByTestId(`agent-tone-${tone}`);
  }

  async openConversation(contactName: string): Promise<void> {
    await this.conversationItemByContact(contactName).click();
  }

  async pauseAi(): Promise<void> {
    await this.pauseAiButton.click();
    await expect(this.resumeAiButton).toBeVisible();
  }

  async resumeAi(): Promise<void> {
    await this.resumeAiButton.click();
    await expect(this.pauseAiButton).toBeVisible();
  }

  async sendManualMessage(text: string): Promise<void> {
    await this.composerTextarea.fill(text);
    await this.sendButton.click();
  }

  async expectMessageVisible(text: string): Promise<void> {
    await expect(this.page.getByText(text, { exact: false }).first()).toBeVisible();
  }

  async updateAgentConfig(params: {
    enabled?: boolean;
    agentName?: string;
    tone?: 'friendly' | 'professional' | 'casual';
    instructions?: string;
    handoffMinutes?: number;
    outOfHoursOnly?: boolean;
  }): Promise<void> {
    if (typeof params.enabled === 'boolean') {
      const current = await this.agentEnabledToggle.isChecked();
      if (current !== params.enabled) {
        await this.agentEnabledToggle.click();
      }
    }
    if (params.agentName !== undefined) {
      await this.agentNameInput.fill(params.agentName);
    }
    if (params.tone) {
      await this.toneOption(params.tone).click();
    }
    if (params.instructions !== undefined) {
      await this.agentInstructionsTextarea.fill(params.instructions);
    }
    if (params.handoffMinutes !== undefined) {
      await this.agentHandoffInput.fill(String(params.handoffMinutes));
    }
    if (typeof params.outOfHoursOnly === 'boolean') {
      const current = await this.agentOutOfHoursToggle.isChecked();
      if (current !== params.outOfHoursOnly) {
        await this.agentOutOfHoursToggle.click();
      }
    }

    await this.agentSaveButton.click();
    await expect(this.agentConfigFeedback).toContainText('salvas com sucesso');
  }
}
