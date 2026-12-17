import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { TemplateService } from './template.service'
import { HttpError } from '../../auth/http-error'
import type {
  MessageTemplateData,
  MessageTemplateRepositoryPort,
  MessageTemplateUpsertData,
} from '../types/templates.types'

function templateRepoMock(rows: MessageTemplateData[] = []) {
  return {
    upsertMany: vi.fn(async (_wabaId: string, upserted: MessageTemplateUpsertData[]) => upserted.length),
    findById: vi.fn(async (id: string) => rows.find((r) => r.id === id) ?? null),
    listApproved: vi.fn(async () => rows),
    listAll: vi.fn(async () => rows),
    remove: vi.fn(async () => {}),
  } as unknown as MessageTemplateRepositoryPort & {
    upsertMany: ReturnType<typeof vi.fn>
    findById: ReturnType<typeof vi.fn>
    listApproved: ReturnType<typeof vi.fn>
    listAll: ReturnType<typeof vi.fn>
    remove: ReturnType<typeof vi.fn>
  }
}

function metaTemplate(overrides: Record<string, unknown> = {}, components: Record<string, unknown>[] = []) {
  return {
    id: '1111222233334444',
    name: 'recordatorio_cita',
    language: 'es',
    status: 'APPROVED',
    category: 'UTILITY',
    parameter_format: 'POSITIONAL',
    quality_score: 'GREEN',
    rejected_reason: undefined,
    components: components.length > 0 ? components : [
      { type: 'BODY', text: 'Hola {{1}}, tu cita es {{2}}.', example: { body_text: [['Ana', '10 am']] } },
      { type: 'FOOTER', text: 'Madame Chantal' },
    ],
    ...overrides,
  }
}

function rowFixture(overrides: Partial<MessageTemplateData> = {}): MessageTemplateData {
  return {
    id: 'uuid-1',
    wabaId: 'waba-test',
    metaTemplateId: '1111222233334444',
    name: 'recordatorio_cita',
    language: 'es',
    category: 'UTILITY',
    status: 'APPROVED',
    parameterFormat: 'POSITIONAL',
    bodyText: 'Hola {{1}}, tu cita es {{2}}.',
    headerText: null,
    footerText: 'Madame Chantal',
    buttons: null,
    components: [{ type: 'BODY', text: 'Hola {{1}}, tu cita es {{2}}.' }],
    variablesCount: 2,
    rejectedReason: null,
    qualityScore: 'GREEN',
    lastSyncedAt: new Date('2026-12-15T00:00:00Z'),
    ...overrides,
  }
}

describe('TemplateService — sincronización con Meta', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  let restore: () => void

  beforeEach(() => {
    restore = () => {}
  })

  afterEach(() => {
    restore()
  })

  function mockFetchOnce(body: unknown, status = 200) {
    fetchMock = vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) as Response)
    globalThis.fetch = fetchMock as unknown as typeof fetch
    restore = () => {
      globalThis.fetch = originalFetch
    }
  }

  const originalFetch = globalThis.fetch

  it('extrae body/header/footer, variables_count POSITIONAL y sube al repo', async () => {
    const repo = templateRepoMock()
    const service = new TemplateService({ templates: repo, wabaId: 'waba-test', accessToken: 'tok' })
    mockFetchOnce({ data: [metaTemplate()] })

    const result = await service.syncFromMeta()

    expect(result.synced).toBe(1)
    expect(repo.upsertMany).toHaveBeenCalledWith('waba-test', [
      expect.objectContaining({
        metaTemplateId: '1111222233334444',
        name: 'recordatorio_cita',
        status: 'APPROVED',
        category: 'UTILITY',
        parameterFormat: 'POSITIONAL',
        bodyText: 'Hola {{1}}, tu cita es {{2}}.',
        variablesCount: 2,
        lastSyncedAt: expect.any(Date),
      }),
    ])
    const callArgs = fetchMock.mock.calls[0]
    expect(String(callArgs[0])).toContain('https://graph.facebook.com/v23.0/waba-test/message_templates')
    expect(String(callArgs[0])).toContain('fields=')
    expect(String(callArgs[0])).toContain('limit=100')
    expect(callArgs[1].headers.Authorization).toBe('Bearer tok')
  })

  it('cuenta variables NAMED ({{nombre}})', async () => {
    const repo = templateRepoMock()
    const service = new TemplateService({ templates: repo, wabaId: 'waba-test', accessToken: 'tok' })
    mockFetchOnce({
      data: [metaTemplate(
        {
          parameter_format: 'NAMED',
          id: '3333222211110000',
          name: 'seguimiento_cliente',
        },
        [
          {
            type: 'BODY',
            text: 'Hola {{first_name}}, te contactamos por tu {{producto}}.',
            example: { body_text_named_params: [{ param_name: 'first_name', example: 'Ana' }, { param_name: 'producto', example: 'Labial' }] },
          },
        ]
      )],
    })

    await service.syncFromMeta()

    const upserted = repo.upsertMany.mock.calls[0][1] as MessageTemplateUpsertData[]
    expect(upserted[0].variablesCount).toBe(2)
  })

  it('paginación: sigue el cursor next y junta todas las filas', async () => {
    const repo = templateRepoMock()
    const service = new TemplateService({ templates: repo, wabaId: 'waba-test', accessToken: 'tok' })
    const page1 = { data: [metaTemplate()], paging: { next: 'https://graph.facebook.com/v23.0/waba-test/message_templates?after=CUR2&fields=x&limit=100' } }
    const page2 = { data: [metaTemplate({ id: '2', name: 'segunda' })] }
    fetchMock = vi.fn(async () => {
      const n = fetchMock.mock.calls.length
      return (n === 1 ? page1 : page2) as unknown as Response
    }) as unknown as ReturnType<typeof vi.fn>
    fetchMock.mockImplementation(async () => {
      const n = fetchMock.mock.calls.length
      const b = n <= 1 ? page1 : page2
      return { ok: true, status: 200, json: async () => b, text: async () => '' } as Response
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch
    restore = () => { globalThis.fetch = originalFetch }

    const result = await service.syncFromMeta()

    expect(result.synced).toBe(2)
    const upserted = repo.upsertMany.mock.calls[0][1] as MessageTemplateUpsertData[]
    expect(upserted).toHaveLength(2)
    expect(upserted[1].name).toBe('segunda')
  })

  it('sin WHATSAPP_WABA_ID → 503 WABA_NOT_CONFIGURED', async () => {
    const repo = templateRepoMock()
    const service = new TemplateService({ templates: repo, wabaId: '', accessToken: 'tok' })
    const err = await service.syncFromMeta().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(HttpError)
    expect((err as HttpError).statusCode).toBe(503)
    expect((err as HttpError).code).toBe('WABA_NOT_CONFIGURED')
  })

  it('error de Graph (permiso 200) → 502 TEMPLATE_SYNC_FAILED con fbtrace en mensaje', async () => {
    const repo = templateRepoMock()
    const service = new TemplateService({ templates: repo, wabaId: 'waba-test', accessToken: 'tok' })
    mockFetchOnce(
      { error: { message: 'Permissions error', code: 200, error_subcode: 2388016, fbtrace_id: 'fb-1' } },
      403
    )
    const err = await service.syncFromMeta().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(HttpError)
    expect((err as HttpError).statusCode).toBe(502)
    expect((err as HttpError).code).toBe('TEMPLATE_SYNC_FAILED')
    expect((err as HttpError).message).toContain('fb-1')
  })
})

describe('TemplateService — soporte de envío (Fase 1: solo BODY)', () => {
  it('HEADER sin variables y botones QUICK_REPLY/URL fija → soportada', () => {
    const service = new TemplateService({
      templates: templateRepoMock(),
      wabaId: 'w',
      accessToken: 't',
    })
    const supported = service.isSendSupported([
      { type: 'HEADER', format: 'TEXT', text: 'Hola de nuevo' },
      { type: 'BODY', text: 'Te contactamos {{1}}.', example: { body_text: [['hoy']] } },
      { type: 'FOOTER', text: 'Madame Chantal' },
      {
        type: 'BUTTONS',
        buttons: [{ type: 'QUICK_REPLY', text: 'Sí, me interesa' }, { type: 'URL', text: 'Menú', url: 'https://mc.mx/menu' }],
      },
    ])
    expect(supported).toBe(true)
  })

  it('HEADER media (IMAGE) → no soportada', () => {
    const service = new TemplateService({ templates: templateRepoMock(), wabaId: 'w', accessToken: 't' })
    expect(service.isSendSupported([
      { type: 'HEADER', format: 'IMAGE', example: { header_handle: ['https://x'] } },
      { type: 'BODY', text: 'Hola' },
    ])).toBe(false)
  })

  it('HEADER TEXT con variables → no soportada en Fase 1', () => {
    const service = new TemplateService({ templates: templateRepoMock(), wabaId: 'w', accessToken: 't' })
    expect(service.isSendSupported([
      { type: 'HEADER', format: 'TEXT', text: 'Hola {{1}}' },
      { type: 'BODY', text: 'Bienvenido' },
    ])).toBe(false)
  })

  it('botón URL con variables → no soportada', () => {
    const service = new TemplateService({ templates: templateRepoMock(), wabaId: 'w', accessToken: 't' })
    expect(service.isSendSupported([
      { type: 'BODY', text: 'Hola {{1}}' },
      { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Ver', url: 'https://mc.mx/t/{{1}}' }] },
    ])).toBe(false)
  })

  it('listForSend filtra por waba, APPROVED y soporte', async () => {
    const repo = templateRepoMock([
      rowFixture({ id: 'uuid-1', name: 'a-soportada' }),
      rowFixture({ id: 'uuid-2', name: 'b-header-media', headerText: null, components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hola' }] }),
    ])
    const service = new TemplateService({ templates: repo, wabaId: 'waba-test', accessToken: 't' })
    const items = await service.listForSend()
    expect(items.map((t) => t.name)).toEqual(['a-soportada'])
  })
})

describe('TemplateService — resolveTemplate (guard del envío)', () => {
  const service = () => new TemplateService({
    templates: templateRepoMock([
      rowFixture({ id: 'uuid-approved' }),
      rowFixture({ id: 'uuid-rejected', status: 'REJECTED', rejectedReason: 'Invalid format' }),
    ]),
    wabaId: 'waba-test',
    accessToken: 't',
  })

  it('id inexistente → 404 TEMPLATE_NOT_FOUND', async () => {
    const err = await service().resolveTemplate('uuid-nada').catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(404)
    expect((err as HttpError).code).toBe('TEMPLATE_NOT_FOUND')
  })

  it('no APPROVED → 422 TEMPLATE_NOT_APPROVED', async () => {
    const err = await service().resolveTemplate('uuid-rejected').catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(422)
    expect((err as HttpError).code).toBe('TEMPLATE_NOT_APPROVED')
  })

  it('APPROVED y soportada → devuelve la fila', async () => {
    const row = await service().resolveTemplate('uuid-approved')
    expect(row.metaTemplateId).toBe('1111222233334444')
  })
})

describe('TemplateService — CRUD (Fase 2)', () => {
  const originalFetch = globalThis.fetch
  let restore: () => void

  beforeEach(() => {
    restore = () => {}
  })
  afterEach(() => {
    restore()
  })

  function mockFetch(responses: Array<{ body: unknown; status?: number }>) {
    let call = 0
    globalThis.fetch = vi.fn(async () => {
      const r = responses[Math.min(call, responses.length - 1)]
      call++
      return {
        ok: (r.status ?? 200) >= 200 && (r.status ?? 200) < 300,
        status: r.status ?? 200,
        json: async () => r.body,
        text: async () => JSON.stringify(r.body),
      } as Response
    }) as unknown as typeof fetch
    restore = () => {
      globalThis.fetch = originalFetch
    }
    return globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  }

  const baseInput = {
    name: 'seguimiento_cita',
    category: 'UTILITY',
    language: 'es',
    body: 'Hola {{1}}, su cita es {{2}}.',
    examples: ['Ana', '10 am'],
  }

  function service() {
    return new TemplateService({
      templates: templateRepoMock([
        rowFixture({ id: 'uuid-1', metaTemplateId: '1111222233334444', status: 'APPROVED' }),
        rowFixture({ id: 'uuid-pending', status: 'PENDING' }),
        rowFixture({ id: 'uuid-rejected', status: 'REJECTED', category: 'MARKETING' }),
        rowFixture({ id: 'uuid-disabled', status: 'DISABLED' }),
      ]),
      wabaId: 'waba-test',
      accessToken: 'tok',
    })
  }

  it('create: POST exacto y upsert local por refetch del template', async () => {
    const fetchMock = mockFetch([
      {
        body: { id: '777', status: 'PENDING', category: 'UTILITY' },
      },
      {
        body: {
          id: '777',
          name: 'seguimiento_cita',
          language: 'es',
          status: 'PENDING',
          category: 'UTILITY',
          parameter_format: 'POSITIONAL',
          components: [
            { type: 'BODY', text: 'Hola {{1}}, su cita es {{2}}.', example: { body_text: [['Ana', '10 am']] } },
          ],
          quality_score: undefined,
          rejected_reason: undefined,
        },
      },
    ])
    const svc = service()
    const result = await svc.create(baseInput)

    expect(result).toEqual({ id: '777', status: 'PENDING', category: 'UTILITY' })
    const calls = (fetchMock as unknown as { mock: { calls: unknown[][] } }).mock.calls
    expect(calls[0][0]).toBe('https://graph.facebook.com/v23.0/waba-test/message_templates')
    expect(calls[0][1].method).toBe('POST')
    expect(JSON.parse(calls[0][1].body)).toEqual({
      name: 'seguimiento_cita',
      language: 'es',
      category: 'UTILITY',
      parameter_format: 'POSITIONAL',
      allow_category_change: true,
      components: [
        {
          type: 'BODY',
          text: 'Hola {{1}}, su cita es {{2}}.',
          example: { body_text: [['Ana', '10 am']] },
        },
      ],
    })
    expect(calls[1][0]).toContain('/777?fields=')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('create: nombre repetido (subcode 2388024) → 409 TEMPLATE_NAME_TAKEN', async () => {
    mockFetch([
      {
        status: 400,
        body: {
          error: {
            message: 'Content in This Language Already Exists',
            code: 100,
            error_subcode: 2388024,
            fbtrace_id: 'f-1',
          },
        },
      },
    ])
    const err = await service()
      .create(baseInput)
      .catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(409)
    expect((err as HttpError).code).toBe('TEMPLATE_NAME_TAKEN')
  })

  it('create: nombre fuera del slug → 422 local SIN llamar a Meta', async () => {
    const s = service()
    const err = await s
      .create({ ...baseInput, name: 'Nombre Bonito' })
      .catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(422)
    expect((err as HttpError).code).toBe('TEMPLATE_VALIDATION_FAILED')
    expect(globalThis.fetch).toBe(originalFetch)
  })

  it('create: categoría no expuesta (AUTHENTICATION) → 422 local', async () => {
    const s = service()
    const err = await s
      .create({ ...baseInput, category: 'AUTHENTICATION' })
      .catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(422)
    expect((err as HttpError).code).toBe('TEMPLATE_VALIDATION_FAILED')
  })

  it('edit: estatus PENDING → 403 sin Meta', async () => {
    const s = service()
    const err = await s
      .edit('uuid-pending', {
        body: 'Hola',
        examples: [],
        buttons: [],
      })
      .catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(403)
    expect((err as HttpError).code).toBe('TEMPLATE_STATUS_NOT_EDITABLE')
    expect(globalThis.fetch).toBe(originalFetch)
  })

  it('edit: cambiar categoría en APPROVED → 403', async () => {
    const s = service()
    const err = await s
      .edit('uuid-1', { body: 'Hola', examples: [], buttons: [], category: 'MARKETING' })
      .catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(403)
    expect((err as HttpError).code).toBe('TEMPLATE_STATUS_NOT_EDITABLE')
  })

  it('edit: POST /{metaId} con componentes completos y refetch local', async () => {
    const fetchMock = mockFetch([
      { body: { success: true } },
      {
        body: {
          id: '1111222233334444',
          name: 'seguimiento_cita',
          language: 'es',
          status: 'PENDING',
          category: 'UTILITY',
          parameter_format: 'POSITIONAL',
          components: [{ type: 'BODY', text: 'Nuevo texto' }],
        },
      },
    ])
    const svc = service()
    const result = await svc.edit('uuid-rejected', {
      body: 'Nuevo texto',
      examples: [],
      buttons: [],
      category: 'UTILITY',
    })

    expect(result.status).toBe('PENDING')
    const calls = (fetchMock as unknown as { mock: { calls: unknown[][] } }).mock.calls
    expect(calls[0][0]).toBe('https://graph.facebook.com/v23.0/1111222233334444')
    expect(JSON.parse(calls[0][1].body)).toEqual({
      category: 'UTILITY',
      allow_category_change: true,
      components: [{ type: 'BODY', text: 'Nuevo texto' }],
    })
  })

  it('edit: cuota de edición excedida en APPROVED → 429 TEMPLATE_EDIT_QUOTA', async () => {
    mockFetch([
      {
        status: 400,
        body: {
          error: {
            message: 'Too many edits: the template was edited less than 24 hours ago',
            code: 100,
            fbtrace_id: 'q-1',
          },
        },
      },
    ])
    const err = await service()
      .edit('uuid-rejected', { body: 'Hola', examples: [], buttons: [] })
      .catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(429)
    expect((err as HttpError).code).toBe('TEMPLATE_EDIT_QUOTA')
  })

  it('delete: DELETE con hsm_id+name y baja local', async () => {
    mockFetch([{ body: { success: true } }])
    const repo = templateRepoMock([
      rowFixture({ id: 'uuid-1', metaTemplateId: '1111222233334444', name: 'prueba_cita' }),
    ])
    const svc = new TemplateService({ templates: repo, wabaId: 'waba-test', accessToken: 'tok' })
    const result = await svc.remove('uuid-1')

    expect(result).toEqual({ deleted: true })
    const fm = globalThis.fetch as unknown as { mock: { calls: unknown[][] } }
    const calls = fm.mock.calls
    expect(calls[0][1].method).toBe('DELETE')
    expect(calls[0][0]).toBe(
      'https://graph.facebook.com/v23.0/waba-test/message_templates?hsm_id=1111222233334444&name=prueba_cita'
    )
    expect(repo.remove).toHaveBeenCalledWith('uuid-1')
  })

  it('delete: DISABLED → 422 sin Meta', async () => {
    const s = service()
    const err = await s.remove('uuid-disabled').catch((e: unknown) => e)
    expect((err as HttpError).statusCode).toBe(422)
    expect((err as HttpError).code).toBe('TEMPLATE_DELETE_DISABLED')
    expect(globalThis.fetch).toBe(originalFetch)
  })
})
