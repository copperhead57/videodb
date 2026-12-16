{*
  Trace template - nexgen
  $Id: trace.tpl,v 1.3 2013/03/12 19:13:18 andig2 Exp $
*}

<!-- {$smarty.template} -->

<!-- Shared CSS -->
<link rel="stylesheet" href="templates/trace.css">

<!-- Template-specific CSS -->
<link rel="stylesheet" href="templates/nexgen/trace.css.inc"  type="text/css" />

<div class="row header">
    <div class="small-12 columns">
        <ul class="button-group right">
            <li>
                <a href="{$url}" class="button small" target="_blank">Open in Browser</a>
            </li>
            <li>
                <a href="trace.php?iframe=1&videodburl={$url}&videodbreload=1" class="button small submit">Reload</a>
            </li>
        </ul>
    </div>
</div>

<!-- IFRAME WRAPPER -->
<div class="fullframe">

    <!-- Spinner overlay -->
    <div id="iframeSpinner">Getting Requested Page…</div>

    <iframe
        id="inlineFrameIMDB"
        src="trace.php?iframe=2&videodburl={$url}">
    </iframe>

</div>

<!-- SCRIPT 1: Sync "Open in Browser" + Reload button -->
<script src="./javascript/trace-reload-button.js"></script>

<!-- Shared spinner/navigation logic -->
<script src="./javascript/trace-spinner.js"></script>