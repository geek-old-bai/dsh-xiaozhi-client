# SPDX-FileCopyrightText: 2026 geek-old-bai
# SPDX-License-Identifier: MIT
# https://github.com/geek-old-bai/dsh-xiaozhi-client

# Private standard I/O adapter for the Windows desktop System.Speech assembly.
# Data lines contain ASCII values or base64. Never bind an audio device or execute a received string.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Speech
$format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(
  16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$utf = [System.Text.Encoding]::UTF8
$synth = $null
$asr = $null
$dictation = $null
$wakeEngine = $null
$lastWord = $null
try {
  while ($null -ne ($line = [Console]::ReadLine())) {
    if ($line.Length -gt 646000) { [Console]::WriteLine('error'); continue }
    $msg = $null
    try {
      $msg = ConvertFrom-Json -InputObject $line
      switch ($msg.op) {
        'init' {
          $voices = @()
          try {
            $synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
            $voices = @($synth.GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Culture.Name })
          } catch { $synth = $null }
          try {
            $culture = [Globalization.CultureInfo]::GetCultureInfo('zh-CN')
            $asr = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)
            $grammar = [System.Speech.Recognition.GrammarBuilder]::new()
            $grammar.Culture = $culture
            $items = [string[]](ConvertFrom-Json -InputObject $utf.GetString([Convert]::FromBase64String($msg.data)))
            $choices = [System.Speech.Recognition.Choices]::new()
            $choices.Add($items)
            $grammar.Append($choices)
            $asr.LoadGrammar([System.Speech.Recognition.Grammar]::new($grammar))
            $asr.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(240)
            $asr.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(360)
            $controls = [string[]](ConvertFrom-Json -InputObject $utf.GetString([Convert]::FromBase64String($msg.controls)))
          } catch {
            if ($null -ne $asr) { $asr.Dispose() }
            $asr = $null
          }
          [Console]::WriteLine(('init {0} {1} {2}' -f ($voices -contains 'zh-CN'), ($voices -contains 'en-US'), ($null -ne $asr)))
        }
        'speak' {
          $text = $utf.GetString([Convert]::FromBase64String($msg.data))
          if (($text.Length -gt 160) -or ($msg.lang -notin @('zh-CN','en-US'))) { throw 'size' }
          $voice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and ($_.VoiceInfo.Culture.Name -eq $msg.lang) } | Select-Object -First 1
          if (-not $voice) { throw 'voice' }
          $synth.SelectVoice($voice.VoiceInfo.Name)
          $synth.Rate = if ($msg.slow) { -3 } else { 0 }
          $stream = [IO.MemoryStream]::new()
          try {
            $synth.SetOutputToAudioStream($stream, $format)
            $synth.Speak($text)
            $synth.SetOutputToNull()
            [Console]::WriteLine('pcm ' + [Convert]::ToBase64String($stream.ToArray()))
          } finally { $stream.Dispose() }
        }
        { $_ -in @('recognize','dictate','wake') } {
          $free = $msg.op -eq 'dictate'
          $wake = $msg.op -eq 'wake'
          if ($wake) {
            $word = $utf.GetString([Convert]::FromBase64String($msg.word))
            if ($word -notmatch '^[\u4e00-\u9fff]{3,8}$') { throw 'word' }
            if ($null -eq $wakeEngine -or $lastWord -ne $word) {
              $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)
              try {
                # Keep normal commands as competing hypotheses. Never change the task grammar.
                $rule = [System.Speech.Recognition.GrammarBuilder]::new()
                $rule.Culture = $culture
                $options = [System.Speech.Recognition.Choices]::new()
                $options.Add([string[]](@($word) + @($items | Where-Object { $_ -ne $word })))
                $rule.Append($options)
                $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($rule))
                $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(240)
                $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(360)
              } catch { $engine.Dispose(); throw }
              if ($null -ne $wakeEngine) { $wakeEngine.Dispose() }
              $wakeEngine = $engine
              $lastWord = $word
            }
          }
          if ($free -and $null -eq $dictation) {
            $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)
            try {
              $dict = [System.Speech.Recognition.DictationGrammar]::new()
              $engine.LoadGrammar($dict)
              $commands = [System.Speech.Recognition.GrammarBuilder]::new()
              $commands.Culture = $culture
              $options = [System.Speech.Recognition.Choices]::new()
              $options.Add($controls)
              $commands.Append($options)
              $rules = [System.Speech.Recognition.Grammar]::new($commands)
              $rules.Name = 'conversation'
              $engine.LoadGrammar($rules)
              $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(650)
              $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(800)
              $dictation = $engine
            } catch { $engine.Dispose(); throw }
          }
          $recognizer = if ($wake) { $wakeEngine } elseif ($free) { $dictation } else { $asr }
          $pcm = [Convert]::FromBase64String($msg.data)
          if (($pcm.Length -lt 3200) -or ($pcm.Length -gt 480000) -or ((-not $free) -and ($pcm.Length -gt 160000))) { throw 'size' }
          $stream = [IO.MemoryStream]::new($pcm, $false)
          try {
            $recognizer.SetInputToAudioStream($stream, $format)
            $result = $recognizer.Recognize([TimeSpan]::FromSeconds(15))
            if ($null -eq $result) {
              [Console]::WriteLine('none')
            } else {
              $confidence = [int][Math]::Round(100 * $result.Confidence)
              [Console]::WriteLine(('heard {0} {1}' -f $confidence, [Convert]::ToBase64String($utf.GetBytes($result.Text))))
            }
          } finally {
            $recognizer.SetInputToNull()
            $stream.Dispose()
            [Array]::Clear($pcm, 0, $pcm.Length)
            $result = $null
          }
        }
        default { [Console]::WriteLine('error') }
      }
    } catch { [Console]::WriteLine('error') }
    finally { $line = $null; $msg = $null }
  }
} finally {
  if ($null -ne $wakeEngine) { $wakeEngine.Dispose() }
  if ($null -ne $dictation) { $dictation.Dispose() }
  if ($null -ne $asr) { $asr.Dispose() }
  if ($null -ne $synth) { $synth.Dispose() }
}
