param([int]$Frames = 120, [int]$Count = 230)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
$references = @([System.Windows.Window].Assembly.Location, [System.Windows.Media.DrawingContext].Assembly.Location, [System.Windows.Threading.Dispatcher].Assembly.Location, 'System.dll', 'System.Core.dll', 'System.Xaml.dll')
Add-Type -Path (Join-Path $PSScriptRoot '../native/HeartOverlay.cs') -ReferencedAssemblies $references
$benchmark = @'
using System;
using System.Diagnostics;
using System.Reflection;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
public static class RendererBenchmark {
    public static string Run(int frames, int count) {
        Type type = null;
        foreach (Assembly assembly in AppDomain.CurrentDomain.GetAssemblies()) {
            type = assembly.GetType("LoveBomb.HeartCanvas"); if (type != null) break;
        }
        BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
        FrameworkElement canvas = (FrameworkElement)Activator.CreateInstance(type, flags, null, new object[] { count, false }, null);
        MethodInfo update = type.GetMethod("Update", flags);
        FieldInfo time = type.GetField("Time", flags), fade = type.GetField("Fade", flags);
        canvas.Measure(new Size(1440, 900)); canvas.Arrange(new Rect(0, 0, 1440, 900)); canvas.UpdateLayout();
        RenderTargetBitmap bitmap = new RenderTargetBitmap(1440, 900, 96, 96, PixelFormats.Pbgra32);
        AppDomain.MonitoringIsEnabled = true;
        Action<int> frame = delegate(int index) {
            if (update != null) update.Invoke(canvas, new object[] { index / 60.0, 1.0 });
            else { time.SetValue(canvas, index / 60.0); fade.SetValue(canvas, 1.0); canvas.InvalidateVisual(); canvas.UpdateLayout(); }
            bitmap.Clear(); bitmap.Render(canvas);
        };
        for (int i = 0; i < 10; i++) frame(i);
        GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
        long allocated = AppDomain.CurrentDomain.MonitoringTotalAllocatedMemorySize;
        Stopwatch clock = Stopwatch.StartNew();
        for (int i = 0; i < frames; i++) frame(i);
        clock.Stop();
        allocated = AppDomain.CurrentDomain.MonitoringTotalAllocatedMemorySize - allocated;
        return string.Format(System.Globalization.CultureInfo.InvariantCulture,
            "frames={0}; hearts={1}; ms/frame={2:F2}; allocatedBytes/frame={3:F0}", frames, count, clock.Elapsed.TotalMilliseconds / frames, (double)allocated / frames);
    }
}
'@
Add-Type -TypeDefinition $benchmark -ReferencedAssemblies $references
[RendererBenchmark]::Run($Frames, $Count)
