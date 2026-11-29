/**
 * new AppError(400, "message")
 * new AppError(400, "message", "stack trace")           // original signature still works
 * new AppError(400, "message", { code: "OTP_EXPIRED" }) // machine-readable code for the frontend
 */
class AppError extends Error {
    public statusCode: number;
    public code?: string;

    constructor(statusCode: number, message: string, stackOrOptions: string | { code?: string; stack?: string } = '') {
        super(message) // throw new Error("Something went wrong")
        this.statusCode = statusCode

        const options = typeof stackOrOptions === 'string' ? { stack: stackOrOptions } : stackOrOptions
        this.code = options.code

        if (options.stack) {
            this.stack = options.stack
        } else {
            Error.captureStackTrace(this, this.constructor)
        }
    }
}

export default AppError
