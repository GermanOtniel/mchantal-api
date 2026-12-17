import { describe, it, expect } from 'vitest'
import { buildTemplateComponents } from './template-builder'

describe('buildTemplateComponents — reglas de forma', () => {
  it('body sin variables: solo BODY', () => {
    const built = buildTemplateComponents({ body: 'Su cita fue confirmada.' })
    expect(built.examples).toEqual([])
    expect(built.components).toEqual([{ type: 'BODY', text: 'Su cita fue confirmada.' }])
  })

  it('body con {{1}} y {{2}} → BODY + example en orden y componentes completos', () => {
    const built = buildTemplateComponents({
      body: 'Hola {{1}}, su cita es {{2}}.',
      examples: ['Ana', '10 am'],
      headerText: 'Madame Chantal',
      footerText: 'Responde NO para cancelar',
      buttons: [{ type: 'QUICK_REPLY', text: 'Confirmar' }],
    })
    expect(built.examples).toEqual(['Ana', '10 am'])
    expect(built.components).toEqual([
      { type: 'HEADER', format: 'TEXT', text: 'Madame Chantal' },
      {
        type: 'BODY',
        text: 'Hola {{1}}, su cita es {{2}}.',
        example: { body_text: [['Ana', '10 am']] },
      },
      { type: 'FOOTER', text: 'Responde NO para cancelar' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirmar' }] },
    ])
  })

  it('variables sin examples suficientes → error (Meta los exige en creación)', () => {
    expect(() =>
      buildTemplateComponents({ body: 'Hola {{1}}, ver {{2}}', examples: ['Ana'] })
    ).toThrow(/ejemplo/i)
  })

  it('variables deben ser consecutivas: {{1}} y {{3}} → error', () => {
    expect(() => buildTemplateComponents({ body: 'Hola {{1}}, ver {{3}}' })).toThrow(
      /consecutivas/
    )
  })

  it('HEADER > 60 caracteres → error', () => {
    expect(() =>
      buildTemplateComponents({ body: 'Hola', headerText: 'x'.repeat(61) })
    ).toThrow(/header/i)
  })

  it('FOOTER > 60 caracteres → error', () => {
    expect(() =>
      buildTemplateComponents({ body: 'Hola', footerText: 'x'.repeat(61) })
    ).toThrow(/footer/i)
  })

  it('BODY > 1024 caracteres → error', () => {
    expect(() => buildTemplateComponents({ body: 'x'.repeat(1025) })).toThrow(/body/i)
  })

  it('> 3 botones → error', () => {
    expect(() =>
      buildTemplateComponents({
        body: 'Hola',
        buttons: [
          { type: 'QUICK_REPLY', text: 'A' },
          { type: 'QUICK_REPLY', text: 'B' },
          { type: 'QUICK_REPLY', text: 'C' },
          { type: 'QUICK_REPLY', text: 'D' },
        ],
      })
    ).toThrow(/3/)
  })

  it('botón URL con url inválida → error', () => {
    expect(() =>
      buildTemplateComponents({
        body: 'Hola',
        buttons: [{ type: 'URL', text: 'Menú', url: 'ftp://x' }],
      })
    ).toThrow(/https/)
  })

  it('botón PHONE_NUMBER sin teléfono E164 → error', () => {
    expect(() =>
      buildTemplateComponents({
        body: 'Hola',
        buttons: [{ type: 'PHONE_NUMBER', text: 'Llámanos', phone_number: '4890 7004' }],
      })
    ).toThrow(/teléfono/i)
  })

  it('HEADER con variables ({{1}}) → error: Fase 2 solo header fijo', () => {
    expect(() =>
      buildTemplateComponents({ body: 'Hola', headerText: 'Hola {{1}}' })
    ).toThrow(/header/i)
  })

  it('botones válidos mixtos → BUTTONS con campos correctos', () => {
    const built = buildTemplateComponents({
      body: 'Hola',
      buttons: [
        { type: 'URL', text: 'Ver catálogo', url: 'https://mchantal.mx/catalogo' },
        { type: 'PHONE_NUMBER', text: 'Llámanos', phone_number: '+525548907004' },
        { type: 'QUICK_REPLY', text: 'No me interesa' },
      ],
    })
    expect(built.components).toEqual([
      { type: 'BODY', text: 'Hola' },
      {
        type: 'BUTTONS',
        buttons: [
          { type: 'URL', text: 'Ver catálogo', url: 'https://mchantal.mx/catalogo' },
          { type: 'PHONE_NUMBER', text: 'Llámanos', phone_number: '+525548907004' },
          { type: 'QUICK_REPLY', text: 'No me interesa' },
        ],
      },
    ])
  })
})
