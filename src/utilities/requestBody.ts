export type SetupTOTPBody = {
	secret: string
	token: string
}

export type TokenTOTPBody = {
	token: string
}

export function isSetupTOTPBody(value: unknown): value is SetupTOTPBody {
	if (!value || typeof value !== 'object') {
		return false
	}

	return (
		'secret' in value &&
		'token' in value &&
		typeof value.secret === 'string' &&
		typeof value.token === 'string'
	)
}

export function isTokenTOTPBody(value: unknown): value is TokenTOTPBody {
	if (!value || typeof value !== 'object') {
		return false
	}

	return 'token' in value && typeof value.token === 'string'
}
