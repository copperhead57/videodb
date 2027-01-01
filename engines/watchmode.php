<?php
/**
 * WATCHMODE Image Parser
 *
 * Lookup cover images from WATCHMODE
 *
 * @package Engines
 */

/**
 *  Get meta information about the engine
  * @todo Include image search capabilities etc in meta information
  * @return (int|string|string[])[]
 */
function watchmodeMeta(): array
{
    return array('name' => 'WATCHMODE', 
                 'stable' => 1, 
                 'capabilities' => array('image'),
                 'config' => array(array('opt'  => '_apikey',
                                         'name' => 'WATCHMODE API Key',
                                         'desc' => 'API Key required to use this function<br>' .
                                                   'Application form for Free API Key available here: ' .
                                                   '<a href="https://api.watchmode.com/requestApiKey" ' .
                                                   'target="_blank" style="color:#0066CC; text-decoration:underline;">' .
                                                   'Watchmode API Key</a>'
                                         )
                                    )
                );
}

/**
 * Search an image on WATCHMODE
 *
 * Searches for a given title on the WATCHMODE and returns the found links in
 * an array
 *
 * @param   string    The search string
 * @return  array     Associative array with id and title
 */
function watchmodeSearch($title)
{
    global $CLIENTERROR;
    global $cache;
    global $config;

    $data = array();
    $data['encoding'] = 'utf-8';

    if (!empty($config['watchmode_apikey']))
    {
        $apiKey = $config['watchmode_apikey'];
    }
    else
    {
        $data[] = array(
            'title'    => 'API Key not set!',
            'imgsmall' => img(),
            'coverurl' => 'no url'
        );

        return $data;
    }

    // Search by title
    $url = 'https://api.watchmode.com/v1/search/'
         . '?apiKey=' . urlencode($apiKey)
         . '&search_field=name'
         . '&search_value=' . urlencode($title);

    $resp = httpClient($url, $cache);

    if (!watchmodeCheckStatus($resp, $data)) 
    {
        return $data;
    }

    $json = json_decode($resp['data']);

    if (empty($json->title_results))
    {
        return $data;
    }

    foreach ($json->title_results as $row)
    {
        if (empty($row->id))
        {
            continue;
        }

        // Retrieve poster information
        $url = 'https://api.watchmode.com/v1/title/'
             . urlencode($row->id)
             . '/details/'
             . '?apiKey=' . urlencode($apiKey);

        $resp = httpClient($url, $cache);

        if (!watchmodeCheckStatus($resp, $data)) 
        {
            continue;
        }

        $details = json_decode($resp['data']);

        if (empty($details->poster))
        {
            continue;
        }

        $res = array();

        $res['title'] = $row->name;

        if (!empty($row->year))
        {
            $res['title'] .= ' (' . $row->year . ')';
        }

        $res['imgsmall'] = $details->poster;
        $res['coverurl'] = $details->poster;

        $data[] = $res;
    }

    return $data;
}

function watchmodeCheckStatus($resp, &$data)
{
    global $CLIENTERROR;

    if ($resp['success']) {
        return true;
    }

    if (strpos($resp['error'], 'status: 401') !== false)
    {
        $data[] = array(
            'title' => 'Invalid API Key set in configuration!',
            'imgsmall' => img(),
            'coverurl' => 'no url'
        );
    }
    else
    {
        $CLIENTERROR .= $resp['error'] . "\n";
    }

    return false;
}