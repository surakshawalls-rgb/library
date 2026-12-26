import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { RazorpayCheckoutOptions, RazorpayFailureResponse } from './razorpay.models';

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: (response: RazorpayFailureResponse) => void): void;
  close(): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

const CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

@Injectable({ providedIn: 'root' })
export class RazorpayService {
  private platformId = inject(PLATFORM_ID);
  private loadPromise: Promise<boolean> | null = null;
  private activeInstance: RazorpayInstance | null = null;

  loadScript(): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) {
      return Promise.resolve(false);
    }
    if (typeof window.Razorpay === 'function') {
      return Promise.resolve(true);
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }

    this.loadPromise = new Promise<boolean>((resolve) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${CHECKOUT_SCRIPT_URL}"]`
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(typeof window.Razorpay === 'function'), {
          once: true,
        });
        existing.addEventListener('error', () => {
          this.loadPromise = null;
          resolve(false);
        }, { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = CHECKOUT_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve(typeof window.Razorpay === 'function');
      script.onerror = () => {
        this.loadPromise = null;
        script.remove();
        resolve(false);
      };
      document.head.appendChild(script);
    });

    return this.loadPromise;
  }

  async openCheckout(
    options: RazorpayCheckoutOptions,
    onFailure: (response: RazorpayFailureResponse) => void
  ): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;
    if (this.activeInstance) {
      // Prevent opening duplicate checkout modals concurrently.
      return false;
    }

    const loaded = await this.loadScript();
    if (!loaded || typeof window.Razorpay !== 'function') {
      return false;
    }

    const wrappedOptions: RazorpayCheckoutOptions = {
      ...options,
      handler: async (res) => {
        this.activeInstance = null;
        await options.handler(res);
      },
      modal: {
        escape: true,
        confirm_close: true,
        ...options.modal,
        ondismiss: () => {
          this.activeInstance = null;
          options.modal?.ondismiss?.();
        },
      },
    };

    const instance = new window.Razorpay(wrappedOptions);
    this.activeInstance = instance;
    instance.on('payment.failed', (failure) => {
      this.activeInstance = null;
      onFailure(failure);
    });
    instance.open();
    return true;
  }

  closeActive(): void {
    try {
      this.activeInstance?.close();
    } catch {
      // Ignore if checkout iframe was already destroyed.
    } finally {
      this.activeInstance = null;
    }
  }
}
