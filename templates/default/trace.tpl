{*
  Template for browsing IMDB through VideoDB - default
  $Id: trace.tpl,v 2.10 2005/05/20 10:02:17 andig2 Exp $
*}

<!-- {$smarty.template} -->

<!-- Shared CSS -->
<link rel="stylesheet" href="templates/trace.css">

<!-- Template-specific CSS -->
<link rel="stylesheet" href="./templates/default/trace.css.inc"  type="text/css" />

<!-- URL + Reload -->
<table width="100%" class="tableborder" style="height:50px;">
  <tr>
    <td>URL: <a href="{$url}" target="_blank">{$url}</a></td>

    <td nowrap="nowrap" align="right" style="text-align:right">
        {if !empty($fetchtime)}{$lang.fetchtime}: {$fetchtime}s{/if}
    </td>

    <td align="right" style="text-align:right;">
    <a href="trace.php?iframe=1&videodburl={$url}&videodbreload=1" class="button submit">Reload</a>
    </td>
  </tr>
</table>

<br />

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