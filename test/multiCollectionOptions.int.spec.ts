import { getTotpOptionsForCollection } from '../src/utilities/getTotpOptionsForCollection'
import { normalizePluginOptions } from '../src/utilities/normalizePluginOptions'
import { resolveTokenCollection, resolveTotpCollection } from '../src/utilities/resolveTotpCollection'

declare const describe: (name: string, fn: () => void) => void
declare const expect: (actual: unknown) => {
	toBe: (expected: unknown) => void
	toBeNull: () => void
	toBeUndefined: () => void
	toEqual: (expected: unknown) => void
	toThrow: (expected: string) => void
}
declare const test: (name: string, fn: () => void) => void

describe('multi-collection TOTP options', () => {
	test('normalizes legacy collection config', () => {
		const options = normalizePluginOptions({ collection: 'users' })

		expect(options.collections).toEqual(['users'])
		expect(options.legacyCollection).toBe('users')
	})

	test('normalizes collections config and removes duplicates', () => {
		const options = normalizePluginOptions({
			collection: 'users',
			collections: ['users', 'super_users'],
		})

		expect(options.collections).toEqual(['users', 'super_users'])
	})

	test('throws when no collection is configured', () => {
		expect(() => normalizePluginOptions({})).toThrow(
			'payload-totp requires `collection` or `collections`.',
		)
	})

	test('resolves per-collection totp options over global defaults', () => {
		const options = normalizePluginOptions({
			collections: ['users', 'super_users'],
			collectionOptions: [
				{
					collection: 'super_users',
					totp: {
						algorithm: 'SHA256',
						digits: 8,
						issuer: 'Admins',
						period: 60,
					},
				},
			],
			totp: {
				issuer: 'Payload',
			},
		})

		expect(
			getTotpOptionsForCollection({
				collection: 'super_users',
				pluginOptions: options,
			}),
		).toEqual({
			algorithm: 'SHA256',
			digits: 8,
			issuer: 'Admins',
			period: 60,
		})
	})

	test('resolves current user collection only when configured', () => {
		const options = normalizePluginOptions({ collections: ['users'] })

		expect(
			resolveTotpCollection({
				pluginOptions: options,
				user: {
					collection: 'users',
				},
			})?.collection,
		).toBe('users')

		expect(
			resolveTotpCollection({
				pluginOptions: options,
				user: {
					collection: 'super_users',
				},
			}),
		).toBeNull()
	})

	test('rejects collection-less tokens when multiple collections are configured', () => {
		const options = normalizePluginOptions({ collections: ['users', 'super_users'] })

		expect(resolveTokenCollection({ pluginOptions: options })).toBeUndefined()
		expect(
			resolveTokenCollection({
				pluginOptions: options,
				tokenCollection: 'super_users',
			}),
		).toBe('super_users')
	})
})
