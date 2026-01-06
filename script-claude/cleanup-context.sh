#!/bin/bash
input=$(cat)
cwd=$(echo "$input" | jq -r '.cwd')
session_id=$(echo "$input" | jq -r '.session_id')

# rm -f "$cwd/.context-$session_id"

