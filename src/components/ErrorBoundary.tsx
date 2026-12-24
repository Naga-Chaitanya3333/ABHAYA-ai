import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getLanguageMeta, type LanguageCode } from '../i18n/languages';
import { translate } from '../i18n/translations';
import { reportCrash } from '../utils/crashReporter';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

function getSavedLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem('abhaya2_preferred_language');
    return getLanguageMeta(saved || 'en').code;
  } catch {
    return 'en';
  }
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    const lang = getSavedLanguage();
    let message = translate(lang, 'errorBoundaryFallback');
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        message = parsed.error.includes('Missing or insufficient permissions')
          ? translate(lang, 'errorBoundaryPermission')
          : parsed.error;
      }
    } catch {
      if (error.message && !error.message.trim().startsWith('{')) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    const componentHint = info.componentStack
      ? info.componentStack.split('\n').filter(Boolean).slice(0, 2).join(' ')
      : '';
    reportCrash('fatal', 'ErrorBoundary', error, componentHint);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      const lang = getSavedLanguage();
      return (
        <div className="min-h-screen bg-[#0B1120] text-[#F1F5F9] flex items-center justify-center p-6">
          <div className="abhaya-panel max-w-md w-full rounded-2xl p-8 text-center">
            <h1 className="text-2xl font-semibold text-white mb-3">
              {translate(lang, 'errorBoundaryTitle')}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">{this.state.message}</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors"
              >
                {translate(lang, 'errorBoundaryReload')}
              </button>
              <a
                href="tel:112"
                className="px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition-colors"
              >
                {translate(lang, 'errorBoundaryCall112')}
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
