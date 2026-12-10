param(
    [Parameter(Mandatory = $true)][string]$EditorPath,
    [Parameter(Mandatory = $true)][int]$ParentId
)

$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
    $references = @(
        [System.Windows.Window].Assembly.Location,
        [System.Windows.Media.DrawingContext].Assembly.Location,
        [System.Windows.Threading.Dispatcher].Assembly.Location,
        'System.dll', 'System.Core.dll', 'System.Xaml.dll'
    )
    Add-Type -Path (Join-Path $PSScriptRoot 'HeartOverlay.cs') -ReferencedAssemblies $references
    [LoveBomb.HeartApplication]::Run($EditorPath, $ParentId)
} catch {
    [Console]::WriteLine("error`t" + $_.Exception.Message.Replace("`r", ' ').Replace("`n", ' '))
    exit 1
}
