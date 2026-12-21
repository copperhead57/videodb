{*
  Template for IMDB Online browsing - modern
  $Id: trace.tpl,v 2.11 2005/10/13 19:30:55 andig2 Exp $
*}

<!-- Shared CSS -->
<link rel="stylesheet" href="templates/trace.css">

<!-- Template-specific CSS -->
<link rel="stylesheet" href="templates/modern/trace.css.inc"  type="text/css" />

<!-- URL + Reload -->
<table width="100%" cellspacing="0" cellpadding="0">
    <tr>
        <td>
            <table width="100%" class="tablefilter" cellspacing="5">
                <tr>
                    <td width="100%">
                        <span class="filterlink">URL: </span>
                        <a href="{$url}" target="_blank">{$url}</a>
                    </td>
                    <td align="right" nowrap>
                        {if $fetchtime}
                            <span class="filterlink">{$lang.fetchtime}: </span>{$fetchtime}s
                        {else}&nbsp;
                        {/if}
                        {if !empty($md5)} {$md5}{/if}
                    </td>
                    <td align="right">
                        <a href="trace.php?iframe=1&videodburl={$url}&videodbreload=1" class="button submit">Reload</a>
                    </td>
                </tr>
            </table>
        </td>
    </tr>
</table>
<br>

<!-- IFRAME WRAPPER -->
<div class="fullframe">

    <!-- Spinner overlay -->
    <div id="iframeSpinner">Getting Requested Page…</div>

    <iframe
        id="inlineFrameIMDB"
        src="trace.php?iframe=2&videodburl={$url}">
    </iframe>
</div>

<br>

<!-- SCRIPT 1: Sync "Open in Browser" + Reload button -->
<script src="./javascript/trace-reload-button.js"></script>

<!-- Shared spinner/navigation logic -->
<script src="./javascript/trace-spinner.js"></script>
