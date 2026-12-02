// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;

namespace Visualizador3D
{
    /// <summary>
    /// Previsualizador do Explorador de Arquivos. Fica leve de propósito: ele só abre o programa
    /// "Visualizador3D.Host.exe" dentro do painel de visualização. O desenho 3D (WebView2) roda nesse
    /// processo próprio, que tem um laço de mensagens normal — dentro do prevhost.exe o WebView2 falha.
    /// </summary>
    [ComVisible(true)]
    [Guid(ClsId)]
    [ClassInterface(ClassInterfaceType.None)]
    [ProgId("Visualizador3D.PreviewHandler")]
    public sealed class PreviewHandler : IPreviewHandler, IInitializeWithFile, IObjectWithSite, IOleWindow
    {
        public const string ClsId = "96af3bea-6c7d-4126-8ea1-a347e5b20d2f";
        private const uint S_FALSE = 1;

        private static readonly string InstallDir = Path.GetDirectoryName(new Uri(typeof(PreviewHandler).Assembly.CodeBase).LocalPath);

        private string _filePath;
        private object _site;
        private IntPtr _parent;
        private Rectangle _bounds;
        private Process _proc;

        private static void Log(string t) => Registro.Log("prévia", t);

        // ---------- IInitializeWithFile ----------
        public void Initialize(string pszFilePath, uint grfMode)
        {
            _filePath = pszFilePath;
            Log("Initialize " + pszFilePath);
        }

        // ---------- IPreviewHandler ----------
        public void SetWindow(IntPtr hwnd, ref RECT rect)
        {
            _parent = hwnd;
            _bounds = rect.ToRectangle();
            Log("SetWindow " + _bounds);
            Mover();
        }

        public void SetRect(ref RECT rect)
        {
            _bounds = rect.ToRectangle();
            Mover();
        }

        public void DoPreview()
        {
            try
            {
                Fechar();
                var exe = Path.Combine(InstallDir, "Visualizador3D.Host.exe");
                var args = "\"" + _filePath + "\" " + _parent.ToInt64() + " " + _bounds.Left + " " + _bounds.Top + " " + _bounds.Width + " " + _bounds.Height;
                Log("DoPreview: " + exe + " " + args);
                _proc = Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false, WorkingDirectory = InstallDir });
            }
            catch (Exception ex)
            {
                Log("DoPreview ERRO: " + ex);
            }
        }

        public void Unload()
        {
            Log("Unload");
            Fechar();
            _filePath = null;
        }

        public void SetFocus()
        {
            var w = Janela();
            if (w != IntPtr.Zero) Native.SetFocus(w);
        }

        public void QueryFocus(out IntPtr phwnd) => phwnd = Native.GetFocus();

        public uint TranslateAccelerator(ref MSG pmsg)
        {
            if (_site is IPreviewHandlerFrame frame) return frame.TranslateAccelerator(ref pmsg);
            return S_FALSE;
        }

        // ---------- IObjectWithSite ----------
        public void SetSite(object pUnkSite) => _site = pUnkSite;

        public void GetSite(ref Guid riid, out object ppvSite) => ppvSite = _site;

        // ---------- IOleWindow ----------
        public void GetWindow(out IntPtr phwnd) => phwnd = _parent;

        public void ContextSensitiveHelp(bool fEnterMode) { }

        // ---------- ajudantes ----------
        private IntPtr Janela() =>
            _parent == IntPtr.Zero ? IntPtr.Zero : Native.FindWindowEx(_parent, IntPtr.Zero, null, Native.TituloJanela);

        private void Mover()
        {
            var w = Janela();
            if (w != IntPtr.Zero)
                Native.SetWindowPos(w, IntPtr.Zero, _bounds.Left, _bounds.Top, _bounds.Width, _bounds.Height, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE);
        }

        private void Fechar()
        {
            try
            {
                var w = Janela();
                if (w != IntPtr.Zero) Native.PostMessage(w, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                if (_proc != null && !_proc.HasExited && !_proc.WaitForExit(1500)) _proc.Kill();
            }
            catch { }
            _proc = null;
        }
    }
}
