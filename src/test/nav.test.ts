import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { StatelessPart } from "../parts"

type Listener = (evt: any) => void

let listeners: Record<string, Listener>
let location: { pathname: string, href: string }
let pushState: ReturnType<typeof vi.fn>
let loadAll: ReturnType<typeof vi.fn>

/**
 * Initializes capture on a fresh copy of the module, since it can only be initialized once.
 */
async function capture(path?: string) {
    const { default: Nav } = await import("../nav")
    Nav.initCapture({ loadAll } as unknown as StatelessPart, path)
    return Nav
}

function click(href: string) {
    const evt = {
        composedPath: () => [{ tagName: 'A', target: '', getAttribute: () => href }],
        stopPropagation: vi.fn(),
        preventDefault: vi.fn(),
    }
    listeners.click(evt)
    return evt
}

function popTo(pathname: string) {
    location.pathname = pathname
    const evt = { stopImmediatePropagation: vi.fn() }
    listeners.popstate(evt)
    return evt
}

// the tests run without a DOM, so stub the few globals that nav uses
beforeEach(() => {
    vi.resetModules()
    listeners = {}
    location = { pathname: '/', href: '' }
    pushState = vi.fn()
    loadAll = vi.fn()
    const addEventListener = (type: string, listener: Listener) => { listeners[type] = listener }
    vi.stubGlobal('document', { addEventListener })
    vi.stubGlobal('window', { addEventListener, location })
    vi.stubGlobal('location', location)
    vi.stubGlobal('history', { pushState })
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("isPathCaptured", () => {
    test.each([
        ['/billing', '/billing', true],
        ['/billing', '/billing/', true],
        ['/billing', '/billing/x', true],
        ['/billing', '/billing?x=1', true],
        ['/billing', '/billing#x', true],
        ['/billing', '/Billing/X', true],
        ['/Billing', '/billing/x', true],
        ['/billing', '/billing_offices', false],
        ['/billing', '/billing-offices/x', false],
        ['/billing', '/bill', false],
        ['/billing', '/other/billing', false],
        ['/billing/', '/billing/x', true],
        ['/billing/', '/billing_offices', false],
        ['/', '/', true],
        ['/', '/billing_offices', true],
    ])("capturing %s, %s -> %s", async (capturePath, path, expected) => {
        const Nav = await capture(capturePath)
        expect(Nav.isPathCaptured(path)).toBe(expected)
    })

    test("captures everything by default", async () => {
        const Nav = await capture()
        expect(Nav.isPathCaptured('/billing_offices')).toBe(true)
    })

    test("is false before capture is initialized", async () => {
        const { default: Nav } = await import("../nav")
        expect(Nav.isPathCaptured('/billing')).toBe(false)
    })
})

describe("clicking a link", () => {
    test("navigates the part for a path under the captured one", async () => {
        await capture('/billing')
        const evt = click('/billing/x')
        expect(evt.preventDefault).toHaveBeenCalled()
        expect(pushState).toHaveBeenCalledWith(null, '', '/billing/x')
        expect(loadAll).toHaveBeenCalledOnce()
    })

    test("leaves a path that only shares the prefix to the browser", async () => {
        await capture('/billing')
        const evt = click('/billing_offices')
        expect(evt.preventDefault).not.toHaveBeenCalled()
        expect(evt.stopPropagation).not.toHaveBeenCalled()
        expect(pushState).not.toHaveBeenCalled()
        expect(loadAll).not.toHaveBeenCalled()
    })
})

describe("popstate", () => {
    test("reloads the part for a path under the captured one", async () => {
        await capture('/billing')
        const evt = popTo('/billing/x')
        expect(loadAll).toHaveBeenCalledOnce()
        expect(evt.stopImmediatePropagation).toHaveBeenCalled()
    })

    test("ignores a path that only shares the prefix", async () => {
        await capture('/billing')
        const evt = popTo('/billing_offices')
        expect(loadAll).not.toHaveBeenCalled()
        expect(evt.stopImmediatePropagation).not.toHaveBeenCalled()
    })
})

describe("visit", () => {
    test("navigates the part for a path under the captured one", async () => {
        const Nav = await capture('/billing')
        Nav.visit('/billing/x')
        expect(pushState).toHaveBeenCalledWith(null, '', '/billing/x')
        expect(loadAll).toHaveBeenCalledOnce()
        expect(location.href).toBe('')
    })

    test("performs a traditional navigation for a path that only shares the prefix", async () => {
        const Nav = await capture('/billing')
        Nav.visit('/billing_offices')
        expect(location.href).toBe('/billing_offices')
        expect(pushState).not.toHaveBeenCalled()
        expect(loadAll).not.toHaveBeenCalled()
    })

    test("tryVisit does nothing for a path that only shares the prefix", async () => {
        const Nav = await capture('/billing')
        expect(Nav.tryVisit('/billing_offices')).toBe(false)
        expect(location.href).toBe('')
        expect(pushState).not.toHaveBeenCalled()
    })
})
