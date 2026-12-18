import 'reflect-metadata'
import { DataSource } from 'typeorm'
import * as dotenv from 'dotenv'
import { resolveSsl } from '../config/db'
import { User } from '../entities/auth/user.entity'
import { RefreshToken } from '../entities/auth/refresh-token.entity'
import { PasswordResetToken } from '../entities/auth/password-reset-token.entity'
import { Campaign } from '../entities/campaigns/campaign.entity'
import { CampaignDocument } from '../entities/campaigns/campaign-document.entity'
import { MatcherDictionary } from '../entities/matcher/matcher-dictionary.entity'
import { WhatsAppContact } from '../entities/whatsapp/whatsapp-contact.entity'
import { WhatsAppConversation } from '../entities/whatsapp/whatsapp-conversation.entity'
import { WhatsAppMessage } from '../entities/whatsapp/whatsapp-message.entity'
import { MessageTemplate } from '../entities/whatsapp/message-template.entity'
import { LeadCapture } from '../entities/leads/lead-capture.entity'
import { CampaignLead } from '../entities/leads/campaign-lead.entity'
import { LeadFlowState } from '../entities/leads/lead-flow-state.entity'
import { LeadEvent } from '../entities/leads/lead-event.entity'
import { Role } from '../entities/rbac/role.entity'
import { Permission } from '../entities/rbac/permission.entity'
import { RolePermission } from '../entities/rbac/role-permission.entity'
import { UserRole } from '../entities/rbac/user-role.entity'
import { AuthInitial1747129600000 } from './migrations/1747129600000-AuthInitial'
import { CampaignsInitial1749000000000 } from './migrations/1749000000000-CampaignsInitial'
import { LeadsWhatsappInitial1749100000000 } from './migrations/1749100000000-LeadsWhatsappInitial'
import { ExecutivesAndAssignmentInitial1750100000000 } from './migrations/1750100000000-ExecutivesAndAssignmentInitial'
import { MatcherDictionariesInitial1750000000000 } from './migrations/1750000000000-MatcherDictionariesInitial'
import { MatcherDictionaryPresetsSeed1750200000000 } from './migrations/1750200000000-MatcherDictionaryPresetsSeed'
import { RbacInitial1750300000000 } from './migrations/1750300000000-RbacInitial'
import { RbacCatalogTrim1750400000000 } from './migrations/1750400000000-RbacCatalogTrim'
import { LeadsListingScopeA1750500000000 } from './migrations/1750500000000-LeadsListingScopeA'
import { LeadsAssignmentFilter1750600000000 } from './migrations/1750600000000-LeadsAssignmentFilter'
import { LeadAttendB1750700000000 } from './migrations/1750700000000-LeadAttendB'
import { CampaignOriginsAnalytics1750800000000 } from './migrations/1750800000000-CampaignOriginsAnalytics'
import { AnalyticsReadPermission1750900000000 } from './migrations/1750900000000-AnalyticsReadPermission'
import { CampaignsKindBase1751000000000 } from './migrations/1751000000000-CampaignsKindBase'
import { CampaignDocumentsMedia1751300000000 } from './migrations/1751300000000-CampaignDocumentsMedia'
import { ConversationLastInboundAt1751400000000 } from './migrations/1751400000000-ConversationLastInboundAt'
import { MatcherDictionariesReadPermission1751500000000 } from './migrations/1751500000000-MatcherDictionariesReadPermission'
import { LeadClosedAt1753000000000 } from './migrations/1753000000000-LeadClosedAt'
import { CreateMessageTemplates1797292800000 } from './migrations/1797292800000-CreateMessageTemplates'
import { AddLastTemplateSentAt1797292900000 } from './migrations/1797292900000-AddLastTemplateSentAt'
import { RbacAddTemplatesPermission1797293000000 } from './migrations/1797293000000-RbacAddTemplatesPermission'
import { RbacAddTemplatesSendPermission1797293100000 } from './migrations/1797293100000-RbacAddTemplatesSendPermission'
import { RbacAddViewPermission1797293200000 } from './migrations/1797293200000-RbacAddViewPermission'

dotenv.config()

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  entities: [User, RefreshToken, PasswordResetToken, Campaign, CampaignDocument, MatcherDictionary, WhatsAppContact, WhatsAppConversation, WhatsAppMessage, MessageTemplate, LeadCapture, CampaignLead, LeadFlowState, LeadEvent, Role, Permission, RolePermission, UserRole],
  migrations: [AuthInitial1747129600000, CampaignsInitial1749000000000, LeadsWhatsappInitial1749100000000, MatcherDictionariesInitial1750000000000, ExecutivesAndAssignmentInitial1750100000000, MatcherDictionaryPresetsSeed1750200000000, RbacInitial1750300000000, RbacCatalogTrim1750400000000, LeadsListingScopeA1750500000000, LeadsAssignmentFilter1750600000000, LeadAttendB1750700000000, CampaignOriginsAnalytics1750800000000, AnalyticsReadPermission1750900000000, CampaignsKindBase1751000000000, CampaignDocumentsMedia1751300000000, ConversationLastInboundAt1751400000000, MatcherDictionariesReadPermission1751500000000, LeadClosedAt1753000000000, CreateMessageTemplates1797292800000, AddLastTemplateSentAt1797292900000, RbacAddTemplatesPermission1797293000000, RbacAddTemplatesSendPermission1797293100000, RbacAddViewPermission1797293200000],
  synchronize: false,
  logging: process.env.NODE_ENV === 'development',
  ssl: resolveSsl(process.env.DB_SSL),
})
