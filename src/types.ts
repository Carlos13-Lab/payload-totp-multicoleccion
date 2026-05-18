import type { TOTP } from 'otpauth'
import type { CollectionSlug, TypedUser } from 'payload'

export type PayloadTOTPCollectionConfig = {
	collection: CollectionSlug
	totp?: Partial<Pick<TOTP, 'algorithm' | 'digits' | 'issuer' | 'period'>>
}

export type PayloadTOTPConfig = {
	collection?: CollectionSlug
	collectionOptions?: PayloadTOTPCollectionConfig[]
	collections?: CollectionSlug[]
	disableAccessWrapper?: boolean
	disabled?: boolean
	forceSetup?: boolean
	forceWhiteBackgroundOnQrCode?: boolean
	totp?: Partial<Pick<TOTP, 'algorithm' | 'digits' | 'issuer' | 'period'>>
}

export type NormalizedPayloadTOTPConfig = {
	collections: CollectionSlug[]
	legacyCollection?: CollectionSlug
} & Omit<PayloadTOTPConfig, 'collection' | 'collections'>

export type UserWithTotp = {
	_strategy?: string
	hasTotp: boolean
} & TypedUser

export type TotpTokenPayload = {
	collection?: CollectionSlug
	originalStrategy: string
	userId: number | string
}
