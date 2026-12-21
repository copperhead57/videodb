{*
  Template for IMDB Online browsing - elegant
  $Id: trace.tpl,v 1.2 2005/05/21 11:48:44 andig2 Exp $
*}

<!-- {$smarty.template} -->
<!-- Shared CSS -->
<link rel="stylesheet" href="./templates/trace.css">

<!-- Template-specific CSS -->
<link rel="stylesheet" href="templates/elegant/trace.css.inc"  type="text/css" />

<div id="actions">
    <h3>URL:</h3>
    <a href="{$url}" target="_blank">{$url}</a>
    <nobr>
    {if !empty($fetchtime)}
        <span class="filterlink">{$lang.fetchtime}: </span>{$fetchtime}s
    {else}
        &nbsp;
    {/if}
    {if !empty($md5)} {$md5}{/if}
    </nobr>
    <a href="trace.php?iframe=1&videodburl={$url}&videodbreload=1" class="button submit">Reload</a>
</div>

<div id="content">
    <div class="fullframe">
        <!-- Spinner overlay -->
        <div id="iframeSpinner">Getting Requested Page…</div>
        <iframe
            id="inlineFrameIMDB"
            title="IMDB Browser"
            width="100%"
            height="100%"
            src="trace.php?iframe=2&videodburl={$url}">
        </iframe>
    </div>

    <!-- SCRIPT 1: Sync "Open in Browser" + Reload button -->
    <script src="./javascript/trace-reload-button.js"></script>

    <!-- Shared spinner/navigation logic -->
    <script src="./javascript/trace-spinner.js"></script>

</div>

